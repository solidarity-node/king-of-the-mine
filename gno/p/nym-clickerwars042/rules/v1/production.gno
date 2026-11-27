package rules

// Effect changes a player's production by a constant Delta, in MG per
// second, during [Start, End). The delta is frozen when the effect begins, so
// a player's production never depends on another player's during a segment.
type Effect struct {
	Start  int64
	End    int64
	Delta  int64
	Source uint64 // the attack that caused it, 0 for a hero's active
}

// BaseRate is a player's production without temporary effects, in MG per
// second: the Burrow plus every production building, each copy multiplied by
// its milestone. Gnomes get +25 % on buildings (Burrow excluded), and so does
// the Foreman's passive; Goblins get −15 % on the total.
func BaseRate(race Race, buildings [NumBuildings]int, heroes Heroes) int64 {
	var fromBuildings int64
	for b := Prospector; b <= CrystalForge; b++ {
		n := buildings[b]
		if n < 0 {
			panic("rules: negative building count")
		}
		fromBuildings += int64(n) * buildingSpecs[b].rate * Milestone(b, n)
	}
	if race == Gnome {
		fromBuildings = fromBuildings * gnomeBuildingRateBP / BP
	}
	if f := HeroPassive(Foreman, heroes[Foreman]); f > 0 {
		fromBuildings = fromBuildings * (BP + f) / BP
	}
	total := buildingSpecs[Burrow].rate + fromBuildings
	if race == Goblin {
		total = total * goblinRateBP / BP
	}
	return total
}

// BuildingsRate is the part of BaseRate that comes from buildings, the
// Burrow excluded: what the Foreman's Overtime doubles.
func BuildingsRate(race Race, buildings [NumBuildings]int, heroes Heroes) int64 {
	var none [NumBuildings]int
	return BaseRate(race, buildings, heroes) - BaseRate(race, none, heroes)
}

// RateAt is the production at instant t: the base rate plus every effect
// active at t, never below zero.
func RateAt(base int64, effects []Effect, t int64) int64 {
	rate := base
	for _, e := range effects {
		if e.Start <= t && t < e.End {
			rate += e.Delta
		}
	}
	if rate < 0 {
		return 0
	}
	return rate
}

// Produced is the total production in MG between t0 and t1. It cuts
// [t0, t1) at every start and end of an effect and adds up
// rate × duration on each segment, the rate being constant inside one.
func Produced(base int64, effects []Effect, t0, t1 int64) int64 {
	if t1 <= t0 {
		return 0
	}
	cuts := []int64{t0, t1}
	for _, e := range effects {
		if e.Start > t0 && e.Start < t1 {
			cuts = append(cuts, e.Start)
		}
		if e.End > t0 && e.End < t1 {
			cuts = append(cuts, e.End)
		}
	}
	sortInt64s(cuts)

	var total int64
	for i := 0; i+1 < len(cuts); i++ {
		a, b := cuts[i], cuts[i+1]
		if a == b {
			continue
		}
		total += RateAt(base, effects, a) * (b - a)
	}
	return total
}

// sortInt64s sorts a short slice in place. Effects per player are bounded,
// so an insertion sort is enough and keeps the package dependency-free.
func sortInt64s(s []int64) {
	for i := 1; i < len(s); i++ {
		for j := i; j > 0 && s[j-1] > s[j]; j-- {
			s[j-1], s[j] = s[j], s[j-1]
		}
	}
}

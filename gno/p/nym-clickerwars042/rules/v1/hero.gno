package rules

// Hero is a hero a player can hire in their own tavern. Each one has a passive, always on, and an active, a free
// action with a cooldown.
type Hero uint8

const (
	Foreman       Hero = iota // buildings produce more; Overtime doubles them for a while
	Engineer                  // buildings cost less; Automaton clicks for the player
	RatTamer                  // Rats divert more; Pack sends a free wave of Rats
	Pilferer                  // raids steal more; Wallwalk makes the next raid ignore Strongboxes
	Sentinel                  // Hide recharges faster; Return to Sender reflects the next attack
	FerretBreeder             // Ferrets cost less; Hunt drives out the Rats in the mine
	NumHeroes
)

// Heroes holds the level of each hero of a player, 0 for a hero not hired.
type Heroes [NumHeroes]int

const (
	MaxHeroes    = 3 // heroes one player can hire
	MaxHeroLevel = 5
)

type heroSpec struct {
	passiveBase int64 // BP, value of the passive at level 1
	passiveStep int64 // BP added per level above 1
	duration    int64 // seconds the active lasts in a 5-minute match at level 1; 0 for an instant active
	cooldown    int64 // seconds between two uses in a 5-minute match at level 1
}

var heroSpecs = [NumHeroes]heroSpec{
	Foreman:       {passiveBase: 1000, passiveStep: 500, duration: 15, cooldown: 90},  // buildings +10 % → +30 %; Overtime
	Engineer:      {passiveBase: 1000, passiveStep: 250, duration: 20, cooldown: 90},  // buildings −10 % → −20 %; Automaton
	RatTamer:      {passiveBase: 3000, passiveStep: 200, cooldown: 90},                // Rats divert 30 % → 38 %; Pack
	Pilferer:      {passiveBase: 5000, passiveStep: 1000, cooldown: 120},              // raids +50 % → +90 %; Wallwalk
	Sentinel:      {passiveBase: 5000, passiveStep: 500, duration: 15, cooldown: 120}, // Hide cooldown −50 % → −70 %; Return to Sender
	FerretBreeder: {passiveBase: 5000, passiveStep: 500, cooldown: 90},                // Ferrets −50 % → −70 %; Hunt
}

// The 1st, 2nd and 3rd hero a player hires cost more and more. The race
// does not change these prices.
var hireCosts = [MaxHeroes]int64{150 * MG, 600 * MG, 2400 * MG}

const (
	heroDurationStepBP int64 = 2000 // each level adds 20 % of the level-1 duration
	heroCooldownStepBP int64 = 1000 // each level removes 10 % of the level-1 cooldown, for instant actives
)

// Hero timings scale with the match: ×1.5 in 10 minutes, ×3 in 30 minutes.
var lengthScaleBP = [NumLengths]int64{
	Length5m:  10000,
	Length10m: 15000,
	Length30m: 30000,
}

// Count is the number of heroes hired.
func (h Heroes) Count() int {
	n := 0
	for _, level := range h {
		if level > 0 {
			n++
		}
	}
	return n
}

// HireCost is the price in MG of the next hero for a player who already
// hired `hired` of them.
func HireCost(hired int) int64 {
	if hired < 0 || hired >= MaxHeroes {
		panic("rules: no hero left to hire")
	}
	return hireCosts[hired]
}

// HeroLevelCost is the price in MG of raising a hero from `level` to the
// next one. rank is its hiring order, from 1 to 3: the first level costs
// what hiring it cost, then each level twice the previous one.
func HeroLevelCost(rank, level int) int64 {
	if rank < 1 || rank > MaxHeroes {
		panic("rules: unknown hero rank")
	}
	if level < 1 || level >= MaxHeroLevel {
		panic("rules: no level to buy")
	}
	return hireCosts[rank-1] << uint(level-1)
}

// HeroPassive is the value in BP of the passive of hero x at this level, 0
// for a hero not hired: the bonus for the Foreman and the Pilferer, the
// discount for the Engineer, the Sentinel and the Ferret Breeder, the share
// of production the Rats divert for the Rat Tamer.
func HeroPassive(x Hero, level int) int64 {
	if x >= NumHeroes {
		panic("rules: unknown hero")
	}
	if level < 0 || level > MaxHeroLevel {
		panic("rules: unknown hero level")
	}
	if level == 0 {
		return 0
	}
	s := heroSpecs[x]
	return s.passiveBase + int64(level-1)*s.passiveStep
}

// HeroDuration is how long the active of hero x lasts, in seconds, at this
// level in a match of length l; 0 for an instant active. Each level adds 20 %
// of the level-1 duration, rounded to the nearest second.
func HeroDuration(x Hero, level int, l Length) int64 {
	s := checkedHeroSpec(x, level, l)
	if s.duration == 0 {
		return 0
	}
	return scaled(s.duration, lengthScaleBP[l], BP+int64(level-1)*heroDurationStepBP)
}

// HeroCooldown is the time between two uses of the active of hero x, in
// seconds, at this level in a match of length l. Each level removes 10 % of
// the level-1 cooldown of an instant active; an active that lasts gets a
// longer duration instead, and keeps its cooldown.
func HeroCooldown(x Hero, level int, l Length) int64 {
	s := checkedHeroSpec(x, level, l)
	step := int64(0)
	if s.duration == 0 {
		step = heroCooldownStepBP
	}
	return scaled(s.cooldown, lengthScaleBP[l], BP-int64(level-1)*step)
}

// checkedHeroSpec checks a hero, a level from 1 and a length, and returns
// the spec of the hero.
func checkedHeroSpec(x Hero, level int, l Length) heroSpec {
	if x >= NumHeroes {
		panic("rules: unknown hero")
	}
	if level < 1 || level > MaxHeroLevel {
		panic("rules: unknown hero level")
	}
	if l >= NumLengths {
		panic("rules: unknown length")
	}
	return heroSpecs[x]
}

// scaled is v × a × b, a and b in BP, rounded to the nearest unit.
func scaled(v, a, b int64) int64 {
	return (v*a*b + BP*BP/2) / (BP * BP)
}

// HideCooldown is the cooldown of the Hide of a player with these heroes in
// a match of length l: the Sentinel shortens it.
func HideCooldown(l Length, heroes Heroes) int64 {
	c := TimingsFor(l).HideCooldown
	if d := HeroPassive(Sentinel, heroes[Sentinel]); d > 0 {
		c = c * (BP - d) / BP
	}
	return c
}

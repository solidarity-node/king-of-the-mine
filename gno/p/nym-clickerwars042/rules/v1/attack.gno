package rules

// Combat.
const (
	// MaxInFlight is how many attacks one player can have travelling at once.
	MaxInFlight = 2

	ratsShareBP      int64 = 2000  // Rats divert 20 % of the target's production
	raidShareBP      int64 = 2500  // a Raid steals 25 % of the unprotected stock
	raidCapMultiple  int64 = 3     // a Raid never steals more than 3 times its cost
	goblinRaidLootBP int64 = 15000 // Goblin Raiders' raids steal 50 % more
	goblinTravelBP   int64 = 7000  // Goblin Raiders' attacks travel 30 % faster
)

// Travel is the travel time in seconds of an attack of kind k launched by a
// player of the given race in a match of length l. Goblin Raiders' attacks are
// 30 % faster, rounded down.
func Travel(k AttackKind, race Race, l Length) int64 {
	t := TimingsFor(l)
	var d int64
	switch k {
	case Rats:
		d = t.TravelRats
	case Raid:
		d = t.TravelRaid
	case CaveIn:
		d = t.TravelCaveIn
	default:
		panic("rules: unknown attack kind")
	}
	if race == Goblin {
		d = d * goblinTravelBP / BP
	}
	return d
}

// RatsDiversion is the production, in MG per second, that a wave of Rats
// diverts from a target producing targetRate when it arrives: 20 %, or what
// the attacker's Rat Tamer sets (30 to 38 %), frozen for the whole duration
// of the Rats.
func RatsDiversion(targetRate int64, attacker Heroes) int64 {
	if targetRate < 0 {
		panic("rules: negative production rate")
	}
	share := ratsShareBP
	if s := HeroPassive(RatTamer, attacker[RatTamer]); s > 0 {
		share = s
	}
	return targetRate * share / BP
}

// RaidLoot is what a Raid steals, in MG, from a target holding stock with
// protectionBP of it protected: 25 % of the unprotected part, 50 % more for
// Goblin Raiders, 50 to 90 % more with the attacker's Pilferer, and never
// more than 3 times the raid's cost.
func RaidLoot(stock, protectionBP int64, attacker Race, heroes Heroes, cost int64) int64 {
	if stock <= 0 || protectionBP >= BP {
		return 0
	}
	if protectionBP < 0 {
		panic("rules: negative protection")
	}
	loot := applyBP(applyBP(stock, BP-protectionBP), raidShareBP)
	if attacker == Goblin {
		loot = applyBP(loot, goblinRaidLootBP)
	}
	if p := HeroPassive(Pilferer, heroes[Pilferer]); p > 0 {
		loot = applyBP(loot, BP+p)
	}
	if limit := raidCapMultiple * cost; loot > limit {
		loot = limit
	}
	return loot
}

// applyBP returns v × bp / BP without overflowing for any stock a match can
// reach: it splits v before multiplying.
func applyBP(v, bp int64) int64 {
	return v/BP*bp + v%BP*bp/BP
}

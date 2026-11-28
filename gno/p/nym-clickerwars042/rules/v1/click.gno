package rules

// Clicks. A click mines gems by hand: 1 gem, plus what the player's click
// upgrades add. The chain never sees the clicks: the app counts them and
// sends only the gems they mined, along with the player's next move or at
// least once a minute (Mine). Each player has a bank of clicking time that
// fills in real time, up to MineWindow seconds; a save is credited with at
// most what clicking at MaxClicksPerSecond for that time mines, and uses the
// time it needs. Clicks made while a save travels are not lost: their time
// stays in the bank.
const (
	MaxClicksPerSecond int64 = 3
	MineWindow         int64 = 60 // seconds of clicking the bank holds at most
	// MineGrace is how long after the end the last mined gems can still be
	// saved, for clicks made before the end; Settle waits for it.
	MineGrace int64 = 10

	clickBase       int64 = 1 * MG // one gem per click
	pickaxeStep     int64 = 1 * MG // each Pickaxe level adds one gem per click
	instinctShareBP int64 = 1000   // each Instinct level adds 10 % of the production per second
	spriteClickBP   int64 = 15000  // Sprite Swarm: clicks +50 %
	dwarfClickBP    int64 = 7000   // Dwarf Wardens: clicks −30 %
)

// Upgrade is a click upgrade a player can buy, level after level.
type Upgrade uint8

const (
	Pickaxe  Upgrade = iota // +1 gem per click, per level
	Instinct                // each click also yields 10 % of the production per second, per level
	NumUpgrades
)

type upgradeSpec struct {
	baseCost int64 // MG, price of the first level
	growth   int64 // BP, price multiplier per level already owned
}

var upgradeSpecs = [NumUpgrades]upgradeSpec{
	Pickaxe:  {baseCost: 50 * MG, growth: 16000},
	Instinct: {baseCost: 300 * MG, growth: 20000},
}

// ClickGain is what one click yields, in MG, for a player of the given race
// with these upgrade levels and this production rate (MG per second).
func ClickGain(race Race, pickaxe, instinct int, rate int64) int64 {
	if pickaxe < 0 || instinct < 0 {
		panic("rules: negative upgrade level")
	}
	if rate < 0 {
		panic("rules: negative production rate")
	}
	gain := clickBase + int64(pickaxe)*pickaxeStep + applyBP(rate, int64(instinct)*instinctShareBP)
	switch race {
	case Sprite:
		gain = applyBP(gain, spriteClickBP)
	case Dwarf:
		gain = applyBP(gain, dwarfClickBP)
	}
	return gain
}

// UpgradeCost is the price in MG of the next level of upgrade u for a player
// who already owns `level` levels.
func UpgradeCost(u Upgrade, level int) int64 {
	if u >= NumUpgrades {
		panic("rules: unknown upgrade")
	}
	if level < 0 {
		panic("rules: negative upgrade level")
	}
	s := upgradeSpecs[u]
	cost := s.baseCost
	for i := 0; i < level; i++ {
		cost = cost * s.growth / BP
		if cost >= MaxCost {
			return MaxCost
		}
	}
	return cost
}

// MineBank is the clicking time, in milliseconds, in a player's bank at t,
// given that it held `bank` at time `at`: it fills in real time, up to
// MineWindow seconds.
func MineBank(bank, at, t int64) int64 {
	if t > at {
		bank += (t - at) * 1000
	}
	if limit := MineWindow * 1000; bank > limit {
		return limit
	}
	return bank
}

// MineCredit is what a save of `gems` MG is credited from a bank of `bank`
// milliseconds of clicking, one click being worth gain MG: at most clicking
// at MaxClicksPerSecond for that time. It returns the gems credited and the
// milliseconds of the bank they use, rounded up.
func MineCredit(gems, gain, bank int64) (credited, used int64) {
	if gain <= 0 || gems <= 0 || bank <= 0 {
		return 0, 0
	}
	perSecond := MaxClicksPerSecond * gain
	credited = bank * perSecond / 1000
	if gems < credited {
		credited = gems
	}
	used = (credited*1000 + perSecond - 1) / perSecond
	if used > bank {
		used = bank
	}
	return credited, used
}

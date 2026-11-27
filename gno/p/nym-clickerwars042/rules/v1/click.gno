package rules

// Clicks. A click mines gems by hand: 1 gem, plus what the player's click
// upgrades add. Clicks are sent to the chain in batches, so each player has a
// bank of clicks that refills at MaxClicksPerSecond, up to ClickBank: a batch
// is credited with at most the clicks banked when it lands.
const (
	MaxClicksPerSecond int64 = 3
	ClickBank          int64 = 30 // 10 s of clicking: room for a batch every few seconds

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

// ClickTokens is the size of a click bank at time t, given that it held
// `tokens` clicks at time `at`: it refills at MaxClicksPerSecond, up to
// ClickBank.
func ClickTokens(tokens, at, t int64) int64 {
	if t > at {
		tokens += (t - at) * MaxClicksPerSecond
	}
	if tokens > ClickBank {
		return ClickBank
	}
	return tokens
}

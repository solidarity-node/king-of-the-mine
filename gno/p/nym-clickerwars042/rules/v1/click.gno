package rules

// Clicks. A click mines gems by hand: 1 gem, plus what the player's click
// upgrades add. The chain never sees the clicks: the app counts them and
// sends only the gems they mined, along with the player's next move or at
// least once a minute (Mine). The chain credits a save with at most what
// clicking at MaxClicksPerSecond since the previous save could have mined,
// over MineWindow seconds at most.
const (
	MaxClicksPerSecond int64 = 3
	MineWindow         int64 = 60 // seconds of clicking one save can credit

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

// MineAllowance is the most gems, in MG, that a save at t can credit to a
// player whose previous save was at `since`, one click being worth gain MG:
// clicking at MaxClicksPerSecond the whole time, over MineWindow seconds at
// most.
func MineAllowance(gain, since, t int64) int64 {
	if gain < 0 {
		panic("rules: negative click gain")
	}
	d := t - since
	if d <= 0 {
		return 0
	}
	if d > MineWindow {
		d = MineWindow
	}
	return d * MaxClicksPerSecond * gain
}

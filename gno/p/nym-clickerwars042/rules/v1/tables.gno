package rules

type buildingSpec struct {
	baseCost int64 // MG, price of the first copy
	growth   int64 // BP, price multiplier per copy already owned
	rate     int64 // MG per second, production of one copy
}

var buildingSpecs = [NumBuildings]buildingSpec{
	Burrow:       {baseCost: 0, growth: 0, rate: 1 * MG},
	Prospector:   {baseCost: 60 * MG, growth: 11500, rate: 1 * MG},
	MineShaft:    {baseCost: 400 * MG, growth: 11500, rate: 5 * MG},
	CrystalForge: {baseCost: 3000 * MG, growth: 11500, rate: 30 * MG},
	Strongbox:    {baseCost: 100 * MG, growth: 15000, rate: 0},
}

// costSpec prices an action as a flat part plus some seconds of the buyer's
// current production, so attacks and defenses stay relevant at every stage.
type costSpec struct {
	base    int64 // MG
	seconds int64 // seconds of the buyer's production rate
}

var attackCosts = [NumAttackKinds]costSpec{
	Rats:   {base: 40 * MG, seconds: 15},
	Raid:   {base: 60 * MG, seconds: 25},
	CaveIn: {base: 100 * MG, seconds: 40},
}

var defenseCosts = [NumDefenseKinds]costSpec{
	Ferret: {base: 30 * MG, seconds: 10},
	Traps:  {base: 40 * MG, seconds: 15},
}

// Race modifiers, in BP.
const (
	gnomeBuildingRateBP  int64 = 12500 // +25 % production from buildings, Burrow excluded
	gnomeAttackCostBP    int64 = 12500 // attacks cost 25 % more
	goblinRateBP         int64 = 8500  // total production −15 %
	dwarfStrongboxBP     int64 = 12000 // Strongboxes protect 20 % more
	dwarfRushBP          int64 = 7000  // Rush gain −30 %
	spriteRushBP         int64 = 12500 // Rush gain +25 %
	spriteBuildingCostBP int64 = 12000 // buildings cost 20 % more
)

// Rush.
const (
	rushFlat    int64 = 15 * MG // flat gain
	rushSeconds int64 = 3       // plus this many seconds of production
)

// Strongboxes: the first protects 30 % of the stock, each next one adds half of
// the previous step, up to a cap.
const (
	strongboxFirstBP    int64 = 3000
	strongboxCapBP      int64 = 6000
	strongboxDwarfCapBP int64 = 7500
)

// MaxCost bounds every price so that integer math can never overflow. It is
// far beyond what any player can afford.
const MaxCost int64 = 1_000_000_000 * MG

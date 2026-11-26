package rules

import "testing"

func eq(t *testing.T, name string, want, got int64) {
	if want != got {
		t.Errorf("%s: want %d, got %d", name, want, got)
	}
}

func mustPanic(t *testing.T, name string, f func()) {
	defer func() {
		if recover() == nil {
			t.Errorf("%s: expected a panic", name)
		}
	}()
	f()
}

func TestFormatAndLength(t *testing.T) {
	eq(t, "1v1 seats", 2, int64(Format1v1.Players()))
	eq(t, "2v2 seats", 4, int64(Format2v2.Players()))
	eq(t, "5 min", 300, Length5m.Seconds())
	eq(t, "10 min", 600, Length10m.Seconds())
	eq(t, "30 min", 1800, Length30m.Seconds())
}

func TestBuildingCost(t *testing.T) {
	eq(t, "first prospector", 60_000, BuildingCost(Prospector, 0, Gnome))
	eq(t, "second prospector", 69_000, BuildingCost(Prospector, 1, Gnome))
	eq(t, "third prospector", 79_350, BuildingCost(Prospector, 2, Gnome))
	eq(t, "first mine shaft", 400_000, BuildingCost(MineShaft, 0, Goblin))
	eq(t, "first crystal forge", 3_000_000, BuildingCost(CrystalForge, 0, Dwarf))
	eq(t, "first strongbox", 100_000, BuildingCost(Strongbox, 0, Gnome))
	eq(t, "second strongbox", 150_000, BuildingCost(Strongbox, 1, Gnome))
	eq(t, "sprite first prospector", 72_000, BuildingCost(Prospector, 0, Sprite))
	eq(t, "sprite second prospector", 82_800, BuildingCost(Prospector, 1, Sprite))
	eq(t, "huge count is capped", MaxCost, BuildingCost(CrystalForge, 10_000, Gnome))
	mustPanic(t, "counter", func() { BuildingCost(Burrow, 0, Gnome) })
	mustPanic(t, "negative count", func() { BuildingCost(Prospector, -1, Gnome) })
}

func TestBaseRate(t *testing.T) {
	var none [NumBuildings]int
	eq(t, "counter only", 1_000, BaseRate(Sprite, none))

	var b [NumBuildings]int
	b[Prospector] = 2
	b[MineShaft] = 1
	b[Strongbox] = 3 // produces nothing
	eq(t, "sprite", 8_000, BaseRate(Sprite, b))
	eq(t, "gnome +25% on buildings only", 9_750, BaseRate(Gnome, b))
	eq(t, "rat -15% on total", 6_800, BaseRate(Goblin, b))

	b[CrystalForge] = 1
	eq(t, "dwarf with crystal forge", 38_000, BaseRate(Dwarf, b))
}

func TestRateAt(t *testing.T) {
	effects := []Effect{
		{Start: 10, End: 20, Delta: 500},
		{Start: 15, End: 30, Delta: -2_000},
	}
	eq(t, "before", 1_000, RateAt(1_000, effects, 5))
	eq(t, "start is inclusive", 1_500, RateAt(1_000, effects, 10))
	eq(t, "clamped at zero", 0, RateAt(1_000, effects, 15))
	eq(t, "end is exclusive", 0, RateAt(1_000, effects, 20))
	eq(t, "after", 1_000, RateAt(1_000, effects, 30))
}

func TestProduced(t *testing.T) {
	eq(t, "no time", 0, Produced(1_000, nil, 10, 10))
	eq(t, "backwards", 0, Produced(1_000, nil, 10, 5))
	eq(t, "no effects", 10_000, Produced(1_000, nil, 0, 10))

	boost := []Effect{{Start: 5, End: 8, Delta: 500}}
	eq(t, "boost inside window", 11_500, Produced(1_000, boost, 0, 10))
	eq(t, "window inside boost", 3_000, Produced(1_000, boost, 6, 8))

	early := []Effect{{Start: -5, End: 3, Delta: 1_000}}
	eq(t, "effect started before t0", 13_000, Produced(1_000, early, 0, 10))

	outside := []Effect{{Start: 20, End: 30, Delta: 9_000}}
	eq(t, "effect outside window", 10_000, Produced(1_000, outside, 0, 10))

	// Rats on the target: -1500/s from 2 to 4 with a 1000/s base. The rate is
	// clamped at 0, so the target loses 2 s of production, not 3000 MG.
	rats := []Effect{{Start: 2, End: 4, Delta: -1_500}}
	eq(t, "clamped segment", 8_000, Produced(1_000, rats, 0, 10))

	// Overlapping effects: +500 on [2,6), +300 on [4,8), base 1000 on [0,10).
	overlap := []Effect{
		{Start: 4, End: 8, Delta: 300},
		{Start: 2, End: 6, Delta: 500},
	}
	// 2s×1000 + 2s×1500 + 2s×1800 + 2s×1300 + 2s×1000 = 13200
	eq(t, "overlapping effects", 13_200, Produced(1_000, overlap, 0, 10))
}

func TestRush(t *testing.T) {
	eq(t, "gnome gain", 18_000, RushGain(Gnome, 1_000))
	eq(t, "sprite gain +25%", 22_500, RushGain(Sprite, 1_000))
	eq(t, "dwarf gain -30%", 12_600, RushGain(Dwarf, 1_000))
	eq(t, "gnome cooldown 5m", 15, RushCooldown(Gnome, Length5m))
	eq(t, "sprite cooldown 5m rounded down", 7, RushCooldown(Sprite, Length5m))
	eq(t, "sprite cooldown 30m", 20, RushCooldown(Sprite, Length30m))
	mustPanic(t, "negative rate", func() { RushGain(Gnome, -1) })
}

func TestAttackAndDefenseCost(t *testing.T) {
	eq(t, "rats", 70_000, AttackCost(Rats, Goblin, 2_000))
	eq(t, "raid", 110_000, AttackCost(Raid, Dwarf, 2_000))
	eq(t, "cave-in", 180_000, AttackCost(CaveIn, Sprite, 2_000))
	eq(t, "gnome rats +25%", 87_500, AttackCost(Rats, Gnome, 2_000))
	eq(t, "ferret", 50_000, DefenseCost(Ferret, 2_000))
	eq(t, "traps", 70_000, DefenseCost(Traps, 2_000))
	eq(t, "huge rate is capped", MaxCost, AttackCost(CaveIn, Goblin, MaxCost))
	mustPanic(t, "negative rate", func() { DefenseCost(Ferret, -1) })
}

func TestStrongboxProtection(t *testing.T) {
	eq(t, "no strongbox", 0, StrongboxProtection(Gnome, 0))
	eq(t, "one strongbox", 3_000, StrongboxProtection(Gnome, 1))
	eq(t, "two strongboxes", 4_500, StrongboxProtection(Gnome, 2))
	eq(t, "three strongboxes", 5_250, StrongboxProtection(Gnome, 3))
	eq(t, "dwarf one strongbox", 3_600, StrongboxProtection(Dwarf, 1))
	if p := StrongboxProtection(Gnome, 100); p > 6_000 {
		t.Errorf("cap: got %d, want at most 6000", p)
	}
	if p := StrongboxProtection(Dwarf, 100); p > 7_500 {
		t.Errorf("dwarf cap: got %d, want at most 7500", p)
	}
}

func TestTimings(t *testing.T) {
	short := TimingsFor(Length5m)
	eq(t, "5m rats travel", 20, short.TravelRats)
	eq(t, "5m intercept travel is C/2 rounded down", 12, short.TravelIntercept())
	long := TimingsFor(Length30m)
	eq(t, "30m power duration", 120, long.PowerDuration)
	eq(t, "30m intercept travel", 45, long.TravelIntercept())
	mustPanic(t, "unknown length", func() { TimingsFor(NumLengths) })
}

func TestTravel(t *testing.T) {
	eq(t, "rats 5m", 20, Travel(Rats, Gnome, Length5m))
	eq(t, "raid 10m", 40, Travel(Raid, Dwarf, Length10m))
	eq(t, "cave-in 30m", 120, Travel(CaveIn, Sprite, Length30m))
	eq(t, "rat raiders are 30% faster", 14, Travel(Rats, Goblin, Length5m))
	eq(t, "rat raiders raid 30m", 63, Travel(Raid, Goblin, Length30m))
	mustPanic(t, "unknown kind", func() { Travel(NumAttackKinds, Gnome, Length5m) })
}

func TestRatsDiversion(t *testing.T) {
	eq(t, "20% of 1 c/s", 200, RatsDiversion(1_000))
	eq(t, "20% of 2.25 c/s", 450, RatsDiversion(2_250))
	eq(t, "nothing to divert", 0, RatsDiversion(0))
}

func TestRaidLoot(t *testing.T) {
	eq(t, "25% of the stock", 31_250, RaidLoot(125_000, 0, Sprite, 85_000))
	eq(t, "one strongbox protects 30%", 4_375, RaidLoot(25_000, 3_000, Sprite, 85_000))
	eq(t, "rat raiders steal 50% more", 46_875, RaidLoot(125_000, 0, Goblin, 85_000))
	eq(t, "capped at 3x the cost", 30_000, RaidLoot(10_000_000, 0, Gnome, 10_000))
	eq(t, "fully protected", 0, RaidLoot(125_000, BP, Gnome, 85_000))
	eq(t, "empty stock", 0, RaidLoot(0, 0, Gnome, 85_000))
	// Huge stocks do not overflow: 25 % of 10^18, then 50 % more.
	eq(t, "huge stock", 250_000_000_000_000_000, RaidLoot(1_000_000_000_000_000_000, 0, Gnome, 1_000_000_000_000_000_000))
	eq(t, "huge stock rat", 375_000_000_000_000_000, RaidLoot(1_000_000_000_000_000_000, 0, Goblin, 1_000_000_000_000_000_000))
}

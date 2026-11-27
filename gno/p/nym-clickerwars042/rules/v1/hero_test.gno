package rules

import "testing"

func level(x Hero, l int) Heroes {
	var h Heroes
	h[x] = l
	return h
}

func TestHireAndLevelCosts(t *testing.T) {
	eq(t, "first hero", 150_000, HireCost(0))
	eq(t, "second hero", 600_000, HireCost(1))
	eq(t, "third hero", 2_400_000, HireCost(2))
	mustPanic(t, "a fourth hero", func() { HireCost(3) })
	mustPanic(t, "negative count", func() { HireCost(-1) })

	eq(t, "first level costs the hiring price", 150_000, HeroLevelCost(1, 1))
	eq(t, "then twice as much each level", 300_000, HeroLevelCost(1, 2))
	eq(t, "level 4 to 5", 1_200_000, HeroLevelCost(1, 4))
	eq(t, "third hero, level 2 to 3", 4_800_000, HeroLevelCost(3, 2))
	mustPanic(t, "past the last level", func() { HeroLevelCost(1, MaxHeroLevel) })
	mustPanic(t, "unknown rank", func() { HeroLevelCost(0, 1) })

	var h Heroes
	h[Foreman], h[Sentinel] = 1, 3
	eq(t, "count", 2, int64(h.Count()))
}

func TestHeroPassives(t *testing.T) {
	eq(t, "not hired", 0, HeroPassive(Foreman, 0))
	eq(t, "foreman 1", 1_000, HeroPassive(Foreman, 1))
	eq(t, "foreman 5", 3_000, HeroPassive(Foreman, 5))
	eq(t, "engineer 5", 2_000, HeroPassive(Engineer, 5))
	eq(t, "rat tamer 1", 3_000, HeroPassive(RatTamer, 1))
	eq(t, "rat tamer 5", 3_800, HeroPassive(RatTamer, 5))
	eq(t, "pilferer 5", 9_000, HeroPassive(Pilferer, 5))
	eq(t, "sentinel 5", 7_000, HeroPassive(Sentinel, 5))
	eq(t, "ferret breeder 5", 7_000, HeroPassive(FerretBreeder, 5))
	mustPanic(t, "level 6", func() { HeroPassive(Foreman, 6) })
	mustPanic(t, "unknown hero", func() { HeroPassive(NumHeroes, 1) })
}

func TestHeroTimings(t *testing.T) {
	eq(t, "overtime 5m", 15, HeroDuration(Foreman, 1, Length5m))
	eq(t, "overtime 10m: 22.5 rounds to 23", 23, HeroDuration(Foreman, 1, Length10m))
	eq(t, "overtime 30m", 45, HeroDuration(Foreman, 1, Length30m))
	eq(t, "overtime level 5", 27, HeroDuration(Foreman, 5, Length5m))
	eq(t, "automaton level 5", 36, HeroDuration(Engineer, 5, Length5m))
	eq(t, "automaton 10m", 30, HeroDuration(Engineer, 1, Length10m))
	eq(t, "return window 10m", 23, HeroDuration(Sentinel, 1, Length10m))
	eq(t, "pack is instant", 0, HeroDuration(RatTamer, 1, Length5m))

	eq(t, "pack cooldown", 90, HeroCooldown(RatTamer, 1, Length5m))
	eq(t, "pack cooldown level 5", 54, HeroCooldown(RatTamer, 5, Length5m))
	eq(t, "wallwalk cooldown level 5", 72, HeroCooldown(Pilferer, 5, Length5m))
	eq(t, "wallwalk cooldown 30m", 360, HeroCooldown(Pilferer, 1, Length30m))
	eq(t, "hunt level 5 in 10m", 81, HeroCooldown(FerretBreeder, 5, Length10m))
	eq(t, "overtime keeps its cooldown", 90, HeroCooldown(Foreman, 5, Length5m))
	eq(t, "overtime cooldown 10m", 135, HeroCooldown(Foreman, 1, Length10m))
	mustPanic(t, "level 0", func() { HeroCooldown(Foreman, 0, Length5m) })
	mustPanic(t, "unknown length", func() { HeroDuration(Foreman, 1, NumLengths) })

	eq(t, "hide cooldown", 60, HideCooldown(Length5m, Heroes{}))
	eq(t, "sentinel halves it", 30, HideCooldown(Length5m, level(Sentinel, 1)))
	eq(t, "sentinel level 5", 18, HideCooldown(Length5m, level(Sentinel, 5)))
}

func TestMilestones(t *testing.T) {
	eq(t, "9 copies", 1, Milestone(Prospector, 9))
	eq(t, "10 copies", 2, Milestone(Prospector, 10))
	eq(t, "25 copies", 4, Milestone(MineShaft, 25))
	eq(t, "50 copies", 8, Milestone(CrystalForge, 50))
	eq(t, "no milestone on strongboxes", 1, Milestone(Strongbox, 60))
	eq(t, "next from 0", 10, int64(NextMilestone(Prospector, 0)))
	eq(t, "next from 10", 25, int64(NextMilestone(Prospector, 10)))
	eq(t, "none after 50", 0, int64(NextMilestone(Prospector, 50)))
	eq(t, "none for strongboxes", 0, int64(NextMilestone(Strongbox, 0)))

	var b [NumBuildings]int
	b[Prospector] = 10
	eq(t, "10 prospectors produce twice", 21_000, BaseRate(Sprite, b, Heroes{}))
}

func TestHeroModifiers(t *testing.T) {
	var b [NumBuildings]int
	b[Prospector] = 2
	b[MineShaft] = 1
	// Buildings 7 g/s, ×1.25 for a Gnome, ×1.10 for the Foreman, then the Burrow.
	eq(t, "foreman on a gnome", 10_625, BaseRate(Gnome, b, level(Foreman, 1)))
	eq(t, "buildings part", 9_625, BuildingsRate(Gnome, b, level(Foreman, 1)))
	eq(t, "engineer", 54_000, BuildingCost(Prospector, 0, Gnome, level(Engineer, 1)))
	eq(t, "engineer level 5 on a sprite", 57_600, BuildingCost(Prospector, 0, Sprite, level(Engineer, 5)))
	eq(t, "ferret breeder", 25_000, DefenseCost(Ferret, 2_000, level(FerretBreeder, 1)))
	eq(t, "traps are not ferrets", 70_000, DefenseCost(Traps, 2_000, level(FerretBreeder, 1)))
	eq(t, "rat tamer", 300, RatsDiversion(1_000, level(RatTamer, 1)))
	eq(t, "rat tamer level 5", 380, RatsDiversion(1_000, level(RatTamer, 5)))
	eq(t, "pilferer", 46_875, RaidLoot(125_000, 0, Sprite, level(Pilferer, 1), 85_000))
	eq(t, "pilferer on a goblin", 70_312, RaidLoot(125_000, 0, Goblin, level(Pilferer, 1), 85_000))
	eq(t, "still capped", 30_000, RaidLoot(10_000_000, 0, Goblin, level(Pilferer, 5), 10_000))
}

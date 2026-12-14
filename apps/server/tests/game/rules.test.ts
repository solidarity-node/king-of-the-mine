// The tests of the rules of King of the Mine (game/rules.ts): their values,
// from the score to the timings.

import { describe, expect, test } from "vitest";
import { AttackKind, Building, Fork, Format, Hero, Length, Race, Upgrade } from "@kingofthemine/core";
import * as Rules from "../../src/game/rules.ts";

const { Gnome, Goblin, Dwarf, Sprite } = Race;
const { Burrow, Prospector, MineShaft, CrystalForge, Strongbox } = Building;
const { Foreman, Engineer, RatTamer, Pilferer, Sentinel, FerretBreeder } = Hero;
const { Short, Medium, Long } = Length;

const none = (): Rules.Heroes => [0, 0, 0, 0, 0, 0];
const level = (hero: Hero, heroLevel: number): Rules.Heroes => {
  const heroes = none();
  heroes[hero] = heroLevel;
  return heroes;
};
const buildings = (counts: Partial<Record<Building, number>>) => [0, 1, 2, 3, 4].map((i) => counts[i as Building] ?? 0);

describe("rules", () => {
  test("format and length", () => {
    expect(Rules.seatsOf(Format.Duel)).toBe(2);
    expect(Rules.seatsOf(Format.Teams)).toBe(4);
    expect(Rules.secondsOf(Short)).toBe(180); // 3 and 5 minutes
    expect(Rules.secondsOf(Medium)).toBe(300);
    expect(Rules.secondsOf(Long)).toBe(900);
  });

  test("building cost", () => {
    expect(Rules.buildingCost(Prospector, 0, Gnome, none())).toBe(60_000);
    expect(Rules.buildingCost(Prospector, 1, Gnome, none())).toBe(69_000);
    expect(Rules.buildingCost(Prospector, 2, Gnome, none())).toBe(79_350);
    expect(Rules.buildingCost(MineShaft, 0, Goblin, none())).toBe(400_000);
    expect(Rules.buildingCost(CrystalForge, 0, Dwarf, none())).toBe(3_000_000);
    expect(Rules.buildingCost(Strongbox, 0, Gnome, none())).toBe(100_000);
    expect(Rules.buildingCost(Strongbox, 1, Gnome, none())).toBe(150_000);
    expect(Rules.buildingCost(Prospector, 0, Sprite, none())).toBe(64_200); // Sprites: +7 %
    expect(Rules.buildingCost(Prospector, 1, Sprite, none())).toBe(73_830);
    expect(Rules.buildingCost(CrystalForge, 10_000, Gnome, none())).toBe(Rules.MaxCost);
    expect(() => Rules.buildingCost(Burrow, 0, Gnome, none())).toThrow();
    expect(() => Rules.buildingCost(Prospector, -1, Gnome, none())).toThrow();
  });

  test("base rate", () => {
    expect(Rules.baseRate(Sprite, buildings({}), none())).toBe(1_000);
    const owned = buildings({ [Prospector]: 2, [MineShaft]: 1, [Strongbox]: 3 });
    expect(Rules.baseRate(Sprite, owned, none())).toBe(8_000);
    expect(Rules.baseRate(Gnome, owned, none())).toBe(8_210); // +3 % on buildings only
    expect(Rules.baseRate(Goblin, owned, none())).toBe(8_000); // Goblins mine as much as the others
    owned[CrystalForge] = 1;
    expect(Rules.baseRate(Dwarf, owned, none())).toBe(38_000);
  });

  test("rate at", () => {
    const effects: Rules.Effect[] = [
      { start: 10, end: 20, delta: 500, source: 0 },
      { start: 15, end: 30, delta: -2_000, source: 0 },
    ];
    expect(Rules.rateAt(1_000, effects, 5)).toBe(1_000);
    expect(Rules.rateAt(1_000, effects, 10)).toBe(1_500); // the start is inclusive
    expect(Rules.rateAt(1_000, effects, 15)).toBe(0); // clamped at zero
    expect(Rules.rateAt(1_000, effects, 20)).toBe(0); // the end is exclusive
    expect(Rules.rateAt(1_000, effects, 30)).toBe(1_000);
  });

  test("produced", () => {
    const effect = (start: number, end: number, delta: number): Rules.Effect => ({ start, end, delta, source: 0 });
    expect(Rules.produced(1_000, [], 10, 10)).toBe(0);
    expect(Rules.produced(1_000, [], 10, 5)).toBe(0);
    expect(Rules.produced(1_000, [], 0, 10)).toBe(10_000);
    expect(Rules.produced(1_000, [effect(5, 8, 500)], 0, 10)).toBe(11_500);
    expect(Rules.produced(1_000, [effect(5, 8, 500)], 6, 8)).toBe(3_000);
    expect(Rules.produced(1_000, [effect(-5, 3, 1_000)], 0, 10)).toBe(13_000);
    expect(Rules.produced(1_000, [effect(20, 30, 9_000)], 0, 10)).toBe(10_000);
    // Rats: -1500/s from 2 to 4 on a base of 1000/s. The rate is clamped at 0, so 2 s are lost, not 3000 MG.
    expect(Rules.produced(1_000, [effect(2, 4, -1_500)], 0, 10)).toBe(8_000);
    // +500 on [2,6), +300 on [4,8): 2×1000 + 2×1500 + 2×1800 + 2×1300 + 2×1000.
    expect(Rules.produced(1_000, [effect(4, 8, 300), effect(2, 6, 500)], 0, 10)).toBe(13_200);
  });

  test("taps", () => {
    // Half a gem a tap, 6 taps a second.
    expect(Rules.MaxTapsPerSecond).toBe(6);
    expect(Rules.tapGain(Gnome, { pickaxe: 0, instinct: 0, rate: 1_000 })).toBe(500);
    expect(Rules.tapGain(Sprite, { pickaxe: 0, instinct: 0, rate: 1_000 })).toBe(532); // Sprites: +6.5 %
    expect(Rules.tapGain(Dwarf, { pickaxe: 0, instinct: 0, rate: 1_000 })).toBe(500);
    expect(Rules.tapGain(Gnome, { pickaxe: 2, instinct: 0, rate: 1_000 })).toBe(1_500);
    expect(Rules.tapGain(Goblin, { pickaxe: 0, instinct: 1, rate: 5_000 })).toBe(650); // + 3 % of the buildings' mining
    expect(Rules.tapGain(Sprite, { pickaxe: 1, instinct: 1, rate: 1_000 })).toBe(1_096); // (0.5 + 0.5 + 0.03) × 1.065
    expect(() => Rules.tapGain(Gnome, { pickaxe: 0, instinct: 0, rate: -1 })).toThrow();
    expect(() => Rules.tapGain(Gnome, { pickaxe: -1, instinct: 0, rate: 0 })).toThrow();
  });

  test("upgrade cost", () => {
    expect(Rules.upgradeCost(Upgrade.Pickaxe, 0)).toBe(50_000);
    expect(Rules.upgradeCost(Upgrade.Pickaxe, 1)).toBe(80_000);
    expect(Rules.upgradeCost(Upgrade.Pickaxe, 2)).toBe(128_000);
    expect(Rules.upgradeCost(Upgrade.Instinct, 0)).toBe(150_000);
    expect(Rules.upgradeCost(Upgrade.Instinct, 1)).toBe(450_000); // ×3 a level
    expect(Rules.upgradeCost(Upgrade.Instinct, 1_000)).toBe(Rules.MaxCost);
    expect(() => Rules.upgradeCost(2 as Upgrade, 0)).toThrow();
  });

  test("mine bank", () => {
    expect(Rules.tapsWorth(5_000, 500)).toBe(15_000); // 5 s × 6 taps × half a gem
    expect(Rules.tapsWorth(1_000, 532)).toBe(3_192);
    expect(Rules.tapsWorth(0, 1_000)).toBe(0);
    expect(Rules.mineFromWorth(4_500, 10_000, 45_000)).toEqual({ credited: 4_500, used: 1_000, spent: 4_500 }); // a tenth of the worth, a tenth of the time
    expect(Rules.mineFromWorth(1_000_000, 9_000, 40_500)).toEqual({ credited: 40_500, used: 9_000, spent: 40_500 });
    expect(Rules.mineFromWorth(7_000, 10_000, 21_000)).toEqual({ credited: 7_000, used: 3_334, spent: 7_002 }); // time rounded up, and its worth
    expect(Rules.mineFromWorth(1_000, 0, 0).credited).toBe(0);
    expect(Rules.mineCredit(4_500, 750, 10_000)).toEqual({ credited: 4_500, used: 1_000 });
    expect(Rules.mineCredit(1_000_000, 750, 9_000)).toEqual({ credited: 40_500, used: 9_000 });
    expect(Rules.mineCredit(7_000, 350, 10_000)).toEqual({ credited: 7_000, used: 3_334 }); // time rounded up
    expect(Rules.mineCredit(1_000, 1_000, 0).credited).toBe(0);
  });

  test("attack cost", () => {
    expect(Rules.attackCost(AttackKind.Rats, Goblin, 2_000)).toBe(46_000);
    expect(Rules.attackCost(AttackKind.Raid, Dwarf, 2_000)).toBe(64_000);
    expect(Rules.attackCost(AttackKind.CaveIn, Sprite, 2_000)).toBe(56_000); // 40 + 8 s × 2 g/s
    expect(Rules.attackCost(AttackKind.Rats, Gnome, 2_000)).toBe(57_500);
    expect(Rules.attackCost(AttackKind.CaveIn, Goblin, Rules.MaxCost)).toBe(Rules.MaxCost);
    expect(() => Rules.attackCost(AttackKind.Rats, Gnome, -1)).toThrow();
  });

  test("intruders: their taps, a player's tap, the thieves' run", () => {
    // A full chase costs about what the attack did, in taps of the target: 60 gems at half a gem a tap is 120 taps, 20 a rat, capped at 16.
    expect(Rules.intruderTaps(AttackKind.Rats, 60_000, 500)).toBe(16);
    expect(Rules.intruderTaps(AttackKind.Rats, 36_000, 500)).toBe(12);
    expect(Rules.intruderTaps(AttackKind.Rats, 0, 500)).toBe(4); // the Rat Tamer's free Pack
    expect(Rules.intruderTaps(AttackKind.Raid, 100_000, 5_000)).toBe(4); // a better tap, fewer taps
    expect(Rules.intruderTaps(AttackKind.CaveIn, 1_000_000, 500)).toBe(24);
    expect(Rules.intruderSpec(AttackKind.Raid).count).toBe(5);
    expect(() => Rules.intruderSpec(AttackKind.Convoy)).toThrow();
    expect(Rules.tapPower(Gnome, none())).toBe(10_000);
    expect(Rules.tapPower(Dwarf, none())).toBe(13_000);
    expect(Rules.tapPower(Gnome, level(FerretBreeder, 1))).toBe(16_000); // +60 %
    expect(Rules.tapPower(Dwarf, level(FerretBreeder, 5))).toBe(23_400); // 1.3 × 1.8
    expect(Rules.thievesRun(Short, none(), Gnome)).toBe(8);
    expect(Rules.thievesRun(Short, none(), Goblin)).toBe(7); // 8 × 0.92
    expect(Rules.thievesRun(Short, level(Sentinel, 1), Gnome)).toBe(10); // +30 %
    expect(Rules.thievesRun(Long, none(), Gnome)).toBe(12);
    expect(Rules.split(10, 3)).toEqual([4, 3, 3]);
    expect(Rules.split(3, 5)).toEqual([1, 1, 1, 0, 0]);
  });

  test("traps and Guard posts", () => {
    expect(Rules.attackCost(AttackKind.Trap, Goblin, 2_000)).toBe(30_000); // 20 + 5 s × 2 g/s
    expect(Rules.travel(AttackKind.Trap, Gnome, Short)).toBe(12);
    expect(Rules.trapSetting(0, Short)).toEqual({ cutBP: 6_000, lasts: 15, tapsBP: 5_000 }); // 20 s × 0.75
    expect(Rules.trapSetting(2, Medium)).toEqual({ cutBP: 1_000, lasts: 100, tapsBP: 15_000 }); // 80 s × 1.25
    expect(Rules.trapSetting(0, Rules.StoryPace)).toEqual({ cutBP: 6_000, lasts: 20, tapsBP: 5_000 });
    expect(() => Rules.trapSetting(3, Short)).toThrow();
    // A trap is one intruder: 60 gems at half a gem a tap is 120 taps, capped at 24, then by its setting.
    expect(Rules.intruderTaps(AttackKind.Trap, 60_000, 500)).toBe(24);
    expect(Rules.intruderTaps(AttackKind.Trap, 60_000, 500, 5_000)).toBe(12);
    expect(Rules.intruderTaps(AttackKind.Trap, 60_000, 500, 15_000)).toBe(36);
    expect(Rules.guardPostCost(0, 2_000)).toBe(80_000); // 50 + 15 s × 2 g/s
    expect(Rules.guardPostCost(1, 2_000)).toBe(144_000);
    expect(Rules.guardPostCost(3, 2_000)).toBe(0); // 3 at most
    expect(() => Rules.buildingCost(Building.GuardPost, 0, Gnome, none())).toThrow();
  });

  test("strongbox protection", () => {
    expect(Rules.strongboxProtection(Gnome, 0)).toBe(0);
    expect(Rules.strongboxProtection(Gnome, 1)).toBe(3_000);
    expect(Rules.strongboxProtection(Gnome, 2)).toBe(4_500);
    expect(Rules.strongboxProtection(Gnome, 3)).toBe(5_250);
    expect(Rules.strongboxProtection(Dwarf, 1)).toBe(3_600);
    expect(Rules.strongboxProtection(Gnome, 100)).toBeLessThanOrEqual(6_000);
    expect(Rules.strongboxProtection(Dwarf, 100)).toBeLessThanOrEqual(7_500);
  });

  test("timings and travel", () => {
    expect(Rules.timingsFor(Short).travelRats).toBe(12);
    expect(Rules.timingsFor(Medium).thievesRun).toBe(8);
    expect(Rules.timingsFor(Rules.StoryPace).travelRats).toBe(16); // story levels keep the 4-minute timings
    expect(() => Rules.timingsFor(4 as Length)).toThrow();
    expect(Rules.travel(AttackKind.Rats, Gnome, Short)).toBe(12);
    expect(Rules.travel(AttackKind.Raid, Dwarf, Medium)).toBe(20);
    expect(Rules.travel(AttackKind.CaveIn, Sprite, Long)).toBe(60);
    expect(Rules.travel(AttackKind.Rats, Goblin, Short)).toBe(8); // Goblins are 30 % faster
    expect(Rules.travel(AttackKind.Raid, Goblin, Long)).toBe(31);
    expect(Rules.travel(AttackKind.Intercept, Gnome, Short)).toBe(7); // half a convoy's 15 s
    expect(Rules.travel(AttackKind.Convoy, Goblin, Short)).toBe(15); // a convoy is not an attack: no Goblin bonus
    expect(() => Rules.travel(9, Gnome, Short)).toThrow();
  });

  test("rats diversion", () => {
    expect(Rules.ratsDiversion(1_000, none())).toBe(250); // 25 %
    expect(Rules.ratsDiversion(2_250, none())).toBe(562);
    expect(Rules.ratsDiversion(0, none())).toBe(0);
  });

  test("raid loot", () => {
    expect(Rules.raidLoot(125_000, 0, Sprite, none(), 85_000)).toBe(31_250);
    expect(Rules.raidLoot(25_000, 3_000, Sprite, none(), 85_000)).toBe(4_375);
    expect(Rules.raidLoot(125_000, 0, Goblin, none(), 85_000)).toBe(46_875);
    expect(Rules.raidLoot(10_000_000, 0, Gnome, none(), 10_000)).toBe(30_000); // capped at 3× the cost
    expect(Rules.raidLoot(125_000, Rules.BP, Gnome, none(), 85_000)).toBe(0);
    expect(Rules.raidLoot(0, 0, Gnome, none(), 85_000)).toBe(0);
    // Huge stocks stay exact: 25 % of 10^15, then 50 % more.
    expect(Rules.raidLoot(1e15, 0, Gnome, none(), 1e15)).toBe(2.5e14);
    expect(Rules.raidLoot(1e15, 0, Goblin, none(), 1e15)).toBe(3.75e14);
  });
});

describe("prices by length", () => {
  test("the shop's fixed prices are 30 % in 3 minutes, 60 % in 5, whole in 15 minutes and in a story level", () => {
    const prospector = Rules.buildingCost(Building.Prospector, 0, Race.Goblin, [0, 0, 0, 0, 0, 0]);
    expect(prospector).toBe(60_000);
    expect(Rules.lengthPrice(Length.Short, prospector)).toBe(18_000);
    expect(Rules.lengthPrice(Length.Medium, prospector)).toBe(36_000);
    expect(Rules.lengthPrice(Length.Long, prospector)).toBe(60_000);
    expect(Rules.lengthPrice(Rules.StoryPace, prospector)).toBe(60_000);
    expect(Rules.lengthPrice(Length.Short, Rules.hireCost(2))).toBe(720_000); // the third hero
    expect(Rules.lengthPrice(Length.Short, 3_000_000)).toBe(900_000); // a Crystal Forge
    expect(Rules.lengthPrice(Length.Short, 1)).toBe(0); // truncated, as Go does
    expect(() => Rules.lengthPrice(9 as Length, 1_000)).toThrow("unknown length");
  });
});

describe("heroes", () => {
  test("hire and level costs", () => {
    expect(Rules.hireCost(0)).toBe(150_000);
    expect(Rules.hireCost(1)).toBe(600_000);
    expect(Rules.hireCost(2)).toBe(2_400_000);
    expect(() => Rules.hireCost(3)).toThrow();
    expect(() => Rules.hireCost(-1)).toThrow();
    // The same for every hero, whatever the order it was hired in.
    expect(Rules.heroLevelCost(1)).toBe(150_000);
    expect(Rules.heroLevelCost(2)).toBe(300_000);
    expect(Rules.heroLevelCost(4)).toBe(1_200_000);
    expect(() => Rules.heroLevelCost(Rules.MaxHeroLevel)).toThrow();
    expect(() => Rules.heroLevelCost(0)).toThrow();
    const heroes = none();
    heroes[Foreman] = 1;
    heroes[Sentinel] = 3;
    expect(Rules.heroCount(heroes)).toBe(2);
  });

  test("passives", () => {
    expect(Rules.heroPassive(Foreman, 0)).toBe(0);
    expect(Rules.heroPassive(Foreman, 1)).toBe(1_000);
    expect(Rules.heroPassive(Foreman, 5)).toBe(1_500); // +10 to +15 %
    expect(Rules.heroPassive(Engineer, 5)).toBe(1_500);
    expect(Rules.heroPassive(RatTamer, 1)).toBe(4_000);
    expect(Rules.heroPassive(RatTamer, 5)).toBe(5_000);
    expect(Rules.heroPassive(Pilferer, 5)).toBe(14_000);
    expect(Rules.heroPassive(Sentinel, 5)).toBe(5_000);
    expect(Rules.heroPassive(FerretBreeder, 5)).toBe(8_000);
    expect(() => Rules.heroPassive(Foreman, 6)).toThrow();
    expect(() => Rules.heroPassive(6 as Hero, 1)).toThrow();
  });

  test("durations and cooldowns", () => {
    expect(Rules.heroDuration(Foreman, 1, Short)).toBe(9); // 15 × 0.6
    // The economy heroes' actives: as long in 5 minutes as in 3, and not longer with the levels.
    expect(Rules.heroDuration(Foreman, 1, Medium)).toBe(9); // 15 × 0.6
    expect(Rules.heroDuration(Foreman, 1, Long)).toBe(14); // 15 × 0.9 = 13.5, rounded up
    expect(Rules.heroDuration(Foreman, 1, Rules.StoryPace)).toBe(12); // 15 × 0.8, as in 4 minutes
    expect(Rules.heroDuration(Foreman, 5, Short)).toBe(9);
    expect(Rules.heroDuration(Engineer, 5, Short)).toBe(12);
    expect(Rules.heroDuration(Engineer, 1, Medium)).toBe(12);
    expect(Rules.heroDuration(Sentinel, 5, Short)).toBe(16); // the others still last 20 % longer a level: 9 × 1.8 = 16.2
    expect(Rules.heroDuration(Sentinel, 1, Medium)).toBe(11); // 15 × 0.75 = 11.25
    expect(Rules.heroDuration(RatTamer, 1, Short)).toBe(0);
    expect(Rules.heroCooldown(RatTamer, 1, Short)).toBe(54);
    expect(Rules.heroCooldown(RatTamer, 5, Short)).toBe(32); // 54 × 0.6 = 32.4
    expect(Rules.heroCooldown(Pilferer, 5, Short)).toBe(43); // 72 × 0.6 = 43.2
    expect(Rules.heroCooldown(Pilferer, 1, Long)).toBe(180);
    expect(Rules.heroCooldown(Sentinel, 1, Short)).toBe(96); // 160 × 0.6
    expect(Rules.heroCooldown(FerretBreeder, 5, Medium)).toBe(41); // 67.5 × 0.6 = 40.5, rounded up
    expect(Rules.heroCooldown(Foreman, 5, Short)).toBe(54);
    expect(Rules.heroCooldown(Foreman, 1, Medium)).toBe(68); // 90 × 0.75 = 67.5, rounded up
    expect(() => Rules.heroCooldown(Foreman, 0, Short)).toThrow();
    expect(() => Rules.heroDuration(Foreman, 1, 4 as Length)).toThrow();
  });

  test("milestones", () => {
    expect(Rules.milestone(Prospector, 9, Medium)).toBe(1);
    expect(Rules.milestone(Prospector, 10, Medium)).toBe(2);
    expect(Rules.milestone(MineShaft, 25, Medium)).toBe(4);
    expect(Rules.milestone(CrystalForge, 50, Medium)).toBe(8);
    expect(Rules.milestone(Strongbox, 60, Medium)).toBe(1);
    expect(Rules.nextMilestone(Prospector, 0, Medium)).toBe(10);
    expect(Rules.nextMilestone(Prospector, 10, Medium)).toBe(25);
    expect(Rules.nextMilestone(Prospector, 50, Medium)).toBe(0);
    expect(Rules.nextMilestone(Strongbox, 0, Medium)).toBe(0);
    expect(Rules.baseRate(Sprite, buildings({ [Prospector]: 10 }), none())).toBe(21_000);
  });

  test("in a 3-minute match, Prospectors reach their first milestone at 7; the other mines, the other lengths and the story keep 10", () => {
    expect(Rules.milestone(Prospector, 6, Short)).toBe(1);
    expect(Rules.milestone(Prospector, 7, Short)).toBe(2);
    expect(Rules.milestone(Prospector, 25, Short)).toBe(4);
    expect(Rules.nextMilestone(Prospector, 0, Short)).toBe(7);
    expect(Rules.nextMilestone(Prospector, 7, Short)).toBe(25);
    expect(Rules.milestone(MineShaft, 7, Short)).toBe(1);
    expect(Rules.nextMilestone(MineShaft, 0, Short)).toBe(10);
    for (const pace of [Medium, Long, Rules.StoryPace]) {
      expect(Rules.milestone(Prospector, 7, pace)).toBe(1);
      expect(Rules.nextMilestone(Prospector, 0, pace)).toBe(10);
    }
    // 7 Prospectors mine 14 g/s in 3 minutes, 7 elsewhere, plus the Burrow.
    const seven = buildings({ [Prospector]: 7 });
    expect(Rules.baseRate(Sprite, seven, none(), undefined, undefined, undefined, Short)).toBe(15_000);
    expect(Rules.baseRate(Sprite, seven, none(), undefined, undefined, undefined, Medium)).toBe(8_000);
    expect(Rules.buildingsRate(Sprite, seven, none(), undefined, undefined, undefined, Short)).toBe(14_000);
    // A cave-in drops them back below it: 14 → 6 g/s.
    expect(Rules.caveIn(Sprite, seven, [0, 0, 0, 0, 0], none(), undefined, undefined, undefined, Short).loss).toBe(
      8_000,
    );
  });

  test("modifiers", () => {
    const owned = buildings({ [Prospector]: 2, [MineShaft]: 1 });
    expect(Rules.baseRate(Gnome, owned, level(Foreman, 1))).toBe(8_931); // 1 + 7 × 1.03 × 1.10
    expect(Rules.buildingsRate(Gnome, owned, level(Foreman, 1))).toBe(7_931);
    expect(Rules.buildingCost(Prospector, 0, Gnome, level(Engineer, 1))).toBe(54_000);
    expect(Rules.buildingCost(Prospector, 0, Sprite, level(Engineer, 5))).toBe(54_570); // 60 × 1.07 × 0.85
    expect(Rules.ratsDiversion(1_000, level(RatTamer, 1))).toBe(400);
    expect(Rules.ratsDiversion(1_000, level(RatTamer, 5))).toBe(500);
    expect(Rules.raidLoot(125_000, 0, Sprite, level(Pilferer, 1), 85_000)).toBe(62_500); // twice the loot
    expect(Rules.raidLoot(125_000, 0, Goblin, level(Pilferer, 1), 85_000)).toBe(93_750);
    expect(Rules.raidLoot(10_000_000, 0, Goblin, level(Pilferer, 5), 10_000)).toBe(30_000);
  });
});

describe("paths at milestones", () => {
  const took = (fork: Fork, path: number) => [0, 0, 0].map((taken, i) => (i === fork ? path : taken));

  test("the forks open at the Prospectors' first milestone (10, 7 in 3 minutes), Pickaxe 3 and Instinct 2", () => {
    expect(Rules.forkReached(Fork.Prospectors, buildings({ [Prospector]: 9 }), [0, 0], Medium)).toBe(false);
    expect(Rules.forkReached(Fork.Prospectors, buildings({ [Prospector]: 10 }), [0, 0], Medium)).toBe(true);
    expect(Rules.forkReached(Fork.Prospectors, buildings({ [Prospector]: 9 }), [0, 0], Rules.StoryPace)).toBe(false);
    expect(Rules.forkReached(Fork.Prospectors, buildings({ [Prospector]: 6 }), [0, 0], Short)).toBe(false);
    expect(Rules.forkReached(Fork.Prospectors, buildings({ [Prospector]: 7 }), [0, 0], Short)).toBe(true);
    expect(Rules.forkReached(Fork.Pickaxe, buildings({}), [2, 0], Short)).toBe(false);
    expect(Rules.forkReached(Fork.Pickaxe, buildings({}), [3, 0], Short)).toBe(true);
    expect(Rules.forkReached(Fork.Instinct, buildings({}), [0, 2], Medium)).toBe(true);
    expect(() => Rules.forkReached(3, buildings({}), [9, 9], Short)).toThrow("unknown fork");
  });

  test("Deep Veins: Prospectors mine 50 % more, cave-ins included; Cheap Picks: Prospectors and Mine Shafts cost 35 % less", () => {
    const ten = buildings({ [Prospector]: 10 });
    expect(Rules.baseRate(Sprite, ten, none())).toBe(21_000); // 10 × 1 × 2 + the Burrow
    expect(Rules.baseRate(Sprite, ten, none(), took(Fork.Prospectors, 1))).toBe(31_000);
    expect(Rules.baseRate(Sprite, ten, none(), took(Fork.Prospectors, 2))).toBe(21_000);
    // A cave-in drops them below the milestone: 30 → 13.5 g/s.
    expect(Rules.caveIn(Sprite, ten, [0, 0, 0, 0, 0], none(), took(Fork.Prospectors, 1)).loss).toBe(16_500);
    expect(Rules.buildingCost(Prospector, 0, Goblin, none(), took(Fork.Prospectors, 2))).toBe(39_000);
    expect(Rules.buildingCost(MineShaft, 0, Goblin, none(), took(Fork.Prospectors, 2))).toBe(260_000);
    expect(Rules.buildingCost(CrystalForge, 0, Goblin, none(), took(Fork.Prospectors, 2))).toBe(3_000_000);
    expect(Rules.buildingCost(Prospector, 0, Goblin, none(), took(Fork.Prospectors, 1))).toBe(60_000);
  });

  test("Golden Pick adds half a gem a tap, Steady Hand 20 %; Sharp Instinct takes 3.75 % of the mining a level, Final Rush doubles the last taps", () => {
    expect(Rules.tapGain(Goblin, { pickaxe: 3, instinct: 0, rate: 0 })).toBe(2_000);
    expect(Rules.tapGain(Goblin, { pickaxe: 3, instinct: 0, rate: 0, paths: took(Fork.Pickaxe, 1) })).toBe(2_500);
    expect(Rules.tapGain(Goblin, { pickaxe: 3, instinct: 0, rate: 0, paths: took(Fork.Pickaxe, 2) })).toBe(2_400);
    expect(Rules.tapGain(Goblin, { pickaxe: 0, instinct: 2, rate: 10_000 })).toBe(1_100); // 0.5 + 2 × 3 % of 10
    expect(Rules.tapGain(Goblin, { pickaxe: 0, instinct: 2, rate: 10_000, paths: took(Fork.Instinct, 1) })).toBe(1_250);
    expect(Rules.tapGain(Goblin, { pickaxe: 0, instinct: 2, rate: 10_000, paths: took(Fork.Instinct, 2) })).toBe(1_100);
    expect(
      Rules.tapGain(Goblin, { pickaxe: 0, instinct: 2, rate: 10_000, paths: took(Fork.Instinct, 2), rush: true }),
    ).toBe(2_200);
    expect(Rules.tapGain(Goblin, { pickaxe: 0, instinct: 2, rate: 10_000, paths: Rules.noPaths, rush: true })).toBe(
      1_100,
    ); // the last seconds alone change nothing
  });
});

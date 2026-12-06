// The workshop of matches of 5 minutes and more:
// the Deep Drill, the crafts, the boosts and the Quake.

import { beforeEach, describe, expect, test } from "vitest";
import { AttackKind, Boost, Building, Craft, Format, Hero, Length, Race } from "@kingofthemine/core";
import * as M from "../../src/game/match.ts";
import * as R from "../../src/game/rules.ts";
import { MG } from "../../src/game/rules.ts";

let now = 0;
let nextId = 0;
const wait = (seconds: number) => {
  now += seconds;
};
const player = (address: string, race: Race): M.Joiner => ({
  address,
  playerId: ++nextId,
  name: address,
  race,
  bot: false,
});

/** A running 1v1 between alice (seat 0) and bob (seat 1), Rock Golems both, at its start, without its trolls. */
function duel(length: Length): M.MatchState {
  const m = M.newMatch(1, Format.Duel, length, now, player("alice", Race.Dwarf));
  m.trolls = [];
  M.join(m, player("bob", Race.Dwarf), -1, now);
  wait(10);
  return m;
}

const seat = (m: M.MatchState, i: number) => M.view(m, now).players![i]!;
const log = (m: M.MatchState) => M.view(m, now).log!;
const give = (m: M.MatchState, i: number, gems: number) => {
  m.seats[i]!.stock = gems * MG;
};

beforeEach(() => {
  now = 1_000_000;
  nextId = 0;
});

describe("the workshop", () => {
  test("opens in matches of 5 minutes and more, not in 3", () => {
    const short = duel(Length.Short);
    const me = seat(short, 0);
    expect([me.workshop, me.craftCost, me.nextCost[Building.DeepDrill], me.quakeCost]).toEqual([
      false,
      [0, 0, 0, 0],
      0,
      0,
    ]);
    expect(me.boosts.map((b) => b.cost)).toEqual([0, 0, 0]);
    const closed = "for matches of 5 minutes and more";
    expect(() => M.build(short, "alice", Building.DeepDrill, now)).toThrow(closed);
    expect(() => M.craft(short, "alice", Craft.Lanterns, now)).toThrow(closed);
    expect(() => M.boost(short, "alice", Boost.GemFever, now)).toThrow(closed);
    expect(() => M.attack(short, "alice", 1, AttackKind.Quake, now)).toThrow(closed);

    const medium = duel(Length.Medium);
    const open = seat(medium, 0);
    expect(open.workshop).toBe(true);
    // 80 % of 1,000, 1,200, 2,500 and 2,500, and of the Deep Drill's 8,000, in 5 minutes.
    expect(open.craftCost).toEqual([800_000, 960_000, 2_000_000, 2_000_000]);
    expect(open.nextCost[Building.DeepDrill]).toBe(6_400_000);
    // Priced on production, as the attacks: 50 gems and 10, 11 and 15 s of 1 gem a second.
    expect(open.boosts.map((b) => [b.cost, b.lasts, b.cooldown])).toEqual([
      [60_000, 15, 90],
      [61_000, 15, 90],
      [65_000, 20, 120],
    ]);
    expect([open.quakeCost, open.quakeTravel, open.quakeLasts]).toEqual([66_000, 25, 33]);
    expect(() => M.craft(medium, "alice", 4, now)).toThrow("unknown craft");
    expect(() => M.boost(medium, "alice", 3, now)).toThrow("unknown boost");
  });

  test("a craft makes a kind of mine mine 50 % more, once", () => {
    const m = duel(Length.Medium);
    give(m, 0, 10_000);
    M.build(m, "alice", Building.Prospector, now); // 48: 60 at 80 % in 5 minutes
    M.build(m, "alice", Building.Prospector, now); // 55.2
    expect(seat(m, 0).rate).toBe(3_000);
    expect(seat(m, 0).craftGain).toEqual([1_000, 0, 0, 0]); // half of the 2 g/s of two Prospectors
    M.craft(m, "alice", Craft.Lanterns, now);
    const me = seat(m, 0);
    expect([me.stock, me.rate, me.crafts, me.craftCost[Craft.Lanterns]]).toEqual([9_096_800, 4_000, [1, 0, 0, 0], 0]);
    expect(me.buildingGain[Building.Prospector]).toBe(1_500); // the next one mines 50 % more too
    expect(() => M.craft(m, "alice", Craft.Lanterns, now)).toThrow("already crafted");
  });

  test("the Deep Drill mines 100 gems a second", () => {
    const m = duel(Length.Medium);
    give(m, 0, 10_000);
    M.build(m, "alice", Building.DeepDrill, now);
    expect([seat(m, 0).stock, seat(m, 0).rate, seat(m, 0).nextCost[Building.DeepDrill]]).toEqual([
      3_600_000, 101_000, 7_360_000,
    ]); // 6,400 at 80 %, then 15 % more
  });

  test("the Reinforced Strongboxes protect 30 % more, up to 80 % (85 % for the Rock Golems)", () => {
    expect([R.strongboxProtection(Race.Goblin, 1), R.strongboxProtection(Race.Goblin, 1, true)]).toEqual([
      3_000, 3_900,
    ]);
    expect([R.strongboxProtection(Race.Dwarf, 1), R.strongboxProtection(Race.Dwarf, 1, true)]).toEqual([3_600, 4_680]);
    expect(R.strongboxProtection(Race.Goblin, 20, true)).toBeLessThanOrEqual(8_000);
    expect(R.strongboxProtection(Race.Dwarf, 20, true)).toBe(8_500);
    const m = duel(Length.Medium);
    give(m, 1, 10_000);
    M.build(m, "bob", Building.Strongbox, now);
    expect([seat(m, 1).protection, seat(m, 1).protectionReinforced]).toEqual([3_600, 4_680]);
    M.craft(m, "bob", Craft.ReinforcedStrongboxes, now);
    expect([seat(m, 1).protection, seat(m, 1).crafts[Craft.ReinforcedStrongboxes]]).toEqual([4_680, 1]);
  });

  test("Gem Fever doubles the taps for 15 s, and the taps banked meanwhile keep their worth", () => {
    const m = duel(Length.Medium);
    wait(10); // 10 s of taps in hand, at half a gem: 30 gems
    M.boost(m, "alice", Boost.GemFever, now); // 60 gems: 50, and 10 s of 1 gem a second
    expect([seat(m, 0).stock, seat(m, 0).clickGain, seat(m, 0).boosts[Boost.GemFever]!.until]).toEqual([
      50_000,
      1_000,
      now + 15,
    ]);
    expect(() => M.boost(m, "alice", Boost.GemFever, now)).toThrow("this boost is recharging");
    wait(5); // 5 s more, at a gem a tap: 30 gems
    expect(M.mine(m, "alice", 1_000_000, now)).toBe(60_000);
    wait(15);
    expect([seat(m, 0).clickGain, seat(m, 0).boosts[Boost.GemFever]!.until]).toEqual([500, 0]);
  });

  test("Overdrive doubles what the buildings mine for 15 s", () => {
    const m = duel(Length.Medium);
    expect(() => M.boost(m, "alice", Boost.Overdrive, now)).toThrow("build something for Overdrive to boost");
    M.build(m, "alice", Building.Prospector, now);
    expect(seat(m, 0).boostGain[Boost.Overdrive]).toBe(15_000); // 15 s of the Prospector's gem a second
    give(m, 0, 1_000);
    M.boost(m, "alice", Boost.Overdrive, now); // 50 gems and 11 s of 2 gems a second
    expect([seat(m, 0).stock, seat(m, 0).rate]).toEqual([928_000, 3_000]);
    wait(15);
    expect(seat(m, 0).rate).toBe(2_000);
  });

  test("Overdrive and the Foreman's Overtime do not add up", () => {
    const m = duel(Length.Medium);
    give(m, 0, 10_000);
    M.build(m, "alice", Building.Prospector, now);
    M.hireHero(m, "alice", Hero.Foreman, now);
    M.useHero(m, "alice", Hero.Foreman, -1, now); // Overtime: the buildings doubled
    expect(seat(m, 0).boostGain[Boost.Overdrive]).toBe(0);
    // The view says until when the other one blocks it, so the app needs no rule to grey the button.
    const overtime = seat(m, 0).heroes[Hero.Foreman]!.until;
    expect(overtime).toBeGreaterThan(now);
    expect(seat(m, 0).boosts[Boost.Overdrive]!.blockedUntil).toBe(overtime);
    expect(() => M.boost(m, "alice", Boost.Overdrive, now)).toThrow("Overtime already doubles your buildings");
    wait(70); // Overtime over (9 s) and recharged (68 s)
    expect(seat(m, 0).boosts[Boost.Overdrive]!.blockedUntil).toBe(0);
    M.boost(m, "alice", Boost.Overdrive, now);
    expect(seat(m, 0).heroes[Hero.Foreman]!.value).toBe(0);
    expect(seat(m, 0).heroes[Hero.Foreman]!.blockedUntil).toBe(seat(m, 0).boosts[Boost.Overdrive]!.until);
    expect(() => M.useHero(m, "alice", Hero.Foreman, -1, now)).toThrow("Overdrive already doubles your buildings");
    wait(15);
    expect(seat(m, 0).heroes[Hero.Foreman]!.blockedUntil).toBe(0);
    M.useHero(m, "alice", Hero.Foreman, -1, now);
  });

  test("the Crystal Shield makes what lands bounce off", () => {
    const m = duel(Length.Medium);
    give(m, 0, 1_000);
    give(m, 1, 1_000);
    M.attack(m, "alice", 1, AttackKind.Raid, now); // lands in 20 s
    wait(10);
    M.boost(m, "bob", Boost.CrystalShield, now); // works 20 s
    wait(14);
    M.resolveUntil(m, now);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "shielded", from: 0, to: 1 }));
    expect(M.view(m, now).intrusions ?? []).toEqual([]);
    expect(seat(m, 1).stock).toBe(1_000_000 - 65_000 + 24_000); // the shield's price, and 24 s of the Burrow: nothing stolen
  });

  test("the Gem Slimes' Quake costs half", () => {
    expect(R.attackCost(AttackKind.Quake, Race.Dwarf, 1_000)).toBe(66_000); // 60 + 6 s × 1 g/s
    expect(R.attackCost(AttackKind.Quake, Race.Goblin, 1_000)).toBe(33_000);
    expect(R.attackCost(AttackKind.Raid, Race.Goblin, 1_000)).toBe(52_000); // their other attacks at full price
  });

  test("a Quake's tremors cut half of what the buildings mine, until each is chased", () => {
    const m = duel(Length.Medium);
    give(m, 1, 10_000);
    M.build(m, "bob", Building.Prospector, now);
    M.build(m, "bob", Building.Prospector, now);
    expect(seat(m, 0).quakeLoss).toEqual([0, 1_000]); // half of bob's two Prospectors
    M.attack(m, "alice", 1, AttackKind.Quake, now);
    expect(() => M.attack(m, "alice", 1, AttackKind.Quake, now)).toThrow("this attack is cooling down");
    wait(25);
    M.resolveUntil(m, now);
    const x = M.view(m, now).intrusions![0]!;
    expect([x.kind, x.share, x.until - now]).toEqual([AttackKind.Quake, [250, 250, 250, 250], 33]);
    expect(seat(m, 1).rate).toBe(2_000);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "quake", from: 0, to: 1, amount: 1_000 }));
    // A tremor of a 66-gem Quake takes 24 taps (the most), a Rock Golem's tap 1.3 of them: 19 taps.
    expect(M.chase(m, "bob", x.id, 0, 19, now)).toBe(19);
    expect(seat(m, 1).rate).toBe(2_250);
  });
});

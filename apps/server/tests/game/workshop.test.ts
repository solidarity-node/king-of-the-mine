// The workshop of matches of 5 minutes and more:
// the Deep Drill, the crafts, the boosts and the Quake.

import { beforeEach, describe, expect, test } from "vitest";
import { AttackKind, Boost, Building, Craft, Format, Hero, Length, Race } from "@kingofthemine/core";
import { guardOf } from "../../src/bots/brain.ts";
import * as MatchEngine from "../../src/game/match.ts";
import * as Rules from "../../src/game/rules.ts";
import { MG } from "../../src/game/rules.ts";

let now = 0;
/** The seconds between a full lobby and the start, the same for every length. */
const countdown = Rules.timingsFor(Length.Short).countdown;
let nextId = 0;
const wait = (seconds: number) => {
  now += seconds;
};
const player = (address: string, race: Race): MatchEngine.Joiner => ({
  address,
  playerId: ++nextId,
  name: address,
  race,
  bot: false,
});

/** A running 1v1 between alice (seat 0) and bob (seat 1), Rock Golems both, at its start, without its trolls. */
/** A running duel of `length` between two Rock Golems, each with 100 gems: the tests count from there. */
function duel(length: Length): MatchEngine.MatchState {
  const match = MatchEngine.newMatch(1, Format.Duel, length, now, player("alice", Race.Dwarf));
  match.trolls = [];
  MatchEngine.join(match, player("bob", Race.Dwarf), -1, now);
  for (const one of match.seats) one.stock = 100 * MG;
  wait(countdown);
  return match;
}

const seat = (match: MatchEngine.MatchState, i: number) => MatchEngine.view(match, now).players![i]!;
const log = (match: MatchEngine.MatchState) => MatchEngine.view(match, now).log!;
const give = (match: MatchEngine.MatchState, i: number, gems: number) => {
  match.seats[i]!.stock = gems * MG;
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
    expect(me.boosts.map((boost) => boost.cost)).toEqual([0, 0, 0]);
    const closed = "for matches of 5 minutes and more";
    expect(() => MatchEngine.build(short, "alice", Building.DeepDrill, now)).toThrow(closed);
    expect(() => MatchEngine.craft(short, "alice", Craft.Lanterns, now)).toThrow(closed);
    expect(() => MatchEngine.boost(short, "alice", Boost.GemFever, now)).toThrow(closed);
    expect(() => MatchEngine.attack(short, "alice", 1, AttackKind.Quake, now)).toThrow(closed);

    const medium = duel(Length.Medium);
    const open = seat(medium, 0);
    expect(open.workshop).toBe(true);
    // 60 % of 1,000, 1,200, 2,500 and 2,500, and of the Deep Drill's 8,000, in 5 minutes.
    expect(open.craftCost).toEqual([600_000, 720_000, 1_500_000, 1_500_000]);
    expect(open.nextCost[Building.DeepDrill]).toBe(4_800_000);
    // Priced on production, as the attacks: 50 gems and 10, 11 and 15 s of 1 gem a second.
    expect(open.boosts.map((boost) => [boost.cost, boost.lasts, boost.cooldown])).toEqual([
      [60_000, 15, 90],
      [61_000, 15, 90],
      [65_000, 20, 120],
    ]);
    expect([open.quakeCost, open.quakeTravel, open.quakeLasts]).toEqual([66_000, 25, 33]);
    expect(() => MatchEngine.craft(medium, "alice", 4, now)).toThrow("unknown craft");
    expect(() => MatchEngine.boost(medium, "alice", 3, now)).toThrow("unknown boost");
  });

  test("a craft makes a kind of mine mine 50 % more, once", () => {
    const match = duel(Length.Medium);
    give(match, 0, 10_000);
    MatchEngine.build(match, "alice", Building.Prospector, now); // 36: 60 at 60 % in 5 minutes
    MatchEngine.build(match, "alice", Building.Prospector, now); // 41.4
    expect(seat(match, 0).rate).toBe(3_000);
    expect(seat(match, 0).craftGain).toEqual([1_000, 0, 0, 0]); // half of the 2 g/s of two Prospectors
    MatchEngine.craft(match, "alice", Craft.Lanterns, now);
    const me = seat(match, 0);
    expect([me.stock, me.rate, me.crafts, me.craftCost[Craft.Lanterns]]).toEqual([9_322_600, 4_000, [1, 0, 0, 0], 0]);
    expect(me.buildingGain[Building.Prospector]).toBe(1_500); // the next one mines 50 % more too
    expect(() => MatchEngine.craft(match, "alice", Craft.Lanterns, now)).toThrow("already crafted");
  });

  test("the Deep Drill mines 100 gems a second", () => {
    const match = duel(Length.Medium);
    give(match, 0, 10_000);
    MatchEngine.build(match, "alice", Building.DeepDrill, now);
    expect([seat(match, 0).stock, seat(match, 0).rate, seat(match, 0).nextCost[Building.DeepDrill]]).toEqual([
      5_200_000, 101_000, 5_520_000,
    ]); // 4,800 at 60 %, then 15 % more
  });

  test("the Reinforced Strongboxes protect 30 % more, up to 80 % (85 % for the Rock Golems)", () => {
    expect([Rules.strongboxProtection(Race.Goblin, 1), Rules.strongboxProtection(Race.Goblin, 1, true)]).toEqual([
      3_000, 3_900,
    ]);
    expect([Rules.strongboxProtection(Race.Dwarf, 1), Rules.strongboxProtection(Race.Dwarf, 1, true)]).toEqual([
      3_600, 4_680,
    ]);
    expect(Rules.strongboxProtection(Race.Goblin, 20, true)).toBeLessThanOrEqual(8_000);
    expect(Rules.strongboxProtection(Race.Dwarf, 20, true)).toBe(8_500);
    const match = duel(Length.Medium);
    give(match, 1, 10_000);
    MatchEngine.build(match, "bob", Building.Strongbox, now);
    expect([seat(match, 1).protection, seat(match, 1).protectionReinforced]).toEqual([3_600, 4_680]);
    MatchEngine.craft(match, "bob", Craft.ReinforcedStrongboxes, now);
    expect([seat(match, 1).protection, seat(match, 1).crafts[Craft.ReinforcedStrongboxes]]).toEqual([4_680, 1]);
  });

  test("Gem Fever doubles the taps for 15 s, and the taps banked meanwhile keep their worth", () => {
    const match = duel(Length.Medium);
    wait(10); // 10 s of taps in hand, at half a gem: 30 gems
    MatchEngine.boost(match, "alice", Boost.GemFever, now); // 60 gems: 50, and 10 s of 1 gem a second
    expect([seat(match, 0).stock, seat(match, 0).tapGain, seat(match, 0).boosts[Boost.GemFever]!.until]).toEqual([
      50_000,
      1_000,
      now + 15,
    ]);
    expect(() => MatchEngine.boost(match, "alice", Boost.GemFever, now)).toThrow("this boost is recharging");
    wait(5); // 5 s more, at a gem a tap: 30 gems
    expect(MatchEngine.mine(match, "alice", 1_000_000, now)).toBe(60_000);
    wait(15);
    expect([seat(match, 0).tapGain, seat(match, 0).boosts[Boost.GemFever]!.until]).toEqual([500, 0]);
  });

  test("Overdrive doubles what the buildings mine for 15 s", () => {
    const match = duel(Length.Medium);
    expect(() => MatchEngine.boost(match, "alice", Boost.Overdrive, now)).toThrow(
      "build something for Overdrive to boost",
    );
    MatchEngine.build(match, "alice", Building.Prospector, now);
    expect(seat(match, 0).boostGain[Boost.Overdrive]).toBe(15_000); // 15 s of the Prospector's gem a second
    give(match, 0, 1_000);
    MatchEngine.boost(match, "alice", Boost.Overdrive, now); // 50 gems and 11 s of 2 gems a second
    expect([seat(match, 0).stock, seat(match, 0).rate]).toEqual([928_000, 3_000]);
    wait(15);
    expect(seat(match, 0).rate).toBe(2_000);
  });

  test("Overdrive and the Foreman's Overtime do not add up", () => {
    const match = duel(Length.Medium);
    give(match, 0, 10_000);
    MatchEngine.build(match, "alice", Building.Prospector, now);
    MatchEngine.hireHero(match, "alice", Hero.Foreman, now);
    MatchEngine.useHero(match, "alice", Hero.Foreman, -1, now); // Overtime: the buildings doubled
    expect(seat(match, 0).boostGain[Boost.Overdrive]).toBe(0);
    // The view says until when the other one blocks it, so the app needs no rule to grey the button.
    const overtime = seat(match, 0).heroes[Hero.Foreman]!.until;
    expect(overtime).toBeGreaterThan(now);
    expect(seat(match, 0).boosts[Boost.Overdrive]!.blockedUntil).toBe(overtime);
    expect(() => MatchEngine.boost(match, "alice", Boost.Overdrive, now)).toThrow(
      "Overtime already doubles your buildings",
    );
    wait(70); // Overtime over (9 s) and recharged (68 s)
    expect(seat(match, 0).boosts[Boost.Overdrive]!.blockedUntil).toBe(0);
    MatchEngine.boost(match, "alice", Boost.Overdrive, now);
    expect(seat(match, 0).heroes[Hero.Foreman]!.value).toBe(0);
    expect(seat(match, 0).heroes[Hero.Foreman]!.blockedUntil).toBe(seat(match, 0).boosts[Boost.Overdrive]!.until);
    expect(() => MatchEngine.useHero(match, "alice", Hero.Foreman, -1, now)).toThrow(
      "Overdrive already doubles your buildings",
    );
    wait(15);
    expect(seat(match, 0).heroes[Hero.Foreman]!.blockedUntil).toBe(0);
    MatchEngine.useHero(match, "alice", Hero.Foreman, -1, now);
  });

  test("the Crystal Shield makes what lands bounce off", () => {
    const match = duel(Length.Medium);
    give(match, 0, 1_000);
    give(match, 1, 1_000);
    MatchEngine.attack(match, "alice", 1, AttackKind.Raid, now); // lands in 20 s
    wait(10);
    MatchEngine.boost(match, "bob", Boost.CrystalShield, now); // works 20 s
    wait(14);
    MatchEngine.resolveUntil(match, now);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "shielded", from: 0, to: 1 }));
    expect(MatchEngine.view(match, now).intrusions ?? []).toEqual([]);
    expect(seat(match, 1).stock).toBe(1_000_000 - 65_000 + 24_000); // the shield's price, and 24 s of the Burrow: nothing stolen
  });

  test("the Gem Slimes' Quake costs half", () => {
    expect(Rules.attackCost(AttackKind.Quake, Race.Dwarf, 1_000)).toBe(66_000); // 60 + 6 s × 1 g/s
    expect(Rules.attackCost(AttackKind.Quake, Race.Goblin, 1_000)).toBe(33_000);
    expect(Rules.attackCost(AttackKind.Raid, Race.Goblin, 1_000)).toBe(52_000); // their other attacks at full price
  });

  test("a Quake's tremors cut half of what the buildings mine, until each is chased", () => {
    const match = duel(Length.Medium);
    give(match, 1, 10_000);
    MatchEngine.build(match, "bob", Building.Prospector, now);
    MatchEngine.build(match, "bob", Building.Prospector, now);
    expect(seat(match, 0).quakeLoss).toEqual([0, 1_000]); // half of bob's two Prospectors
    MatchEngine.attack(match, "alice", 1, AttackKind.Quake, now);
    expect(() => MatchEngine.attack(match, "alice", 1, AttackKind.Quake, now)).toThrow("this attack is cooling down");
    wait(25);
    MatchEngine.resolveUntil(match, now);
    const quake = MatchEngine.view(match, now).intrusions![0]!;
    expect([quake.kind, quake.share, quake.until - now]).toEqual([AttackKind.Quake, [250, 250, 250, 250], 33]);
    expect(seat(match, 1).rate).toBe(2_000);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "quake", from: 0, to: 1, amount: 1_000 }));
    // A tremor of a 66-gem Quake takes 24 taps (the most), a Rock Golem's tap 1.3 of them: 19 taps.
    expect(MatchEngine.chase(match, "bob", quake.id, 0, 19, now)).toBe(19);
    expect(seat(match, 1).rate).toBe(2_250);

    // What the tremors took and would take, as for rats: the chased one stopped at once.
    wait(10);
    const after = MatchEngine.view(match, now).intrusions![0]!;
    expect([after.taken, after.potential]).toEqual([3 * 250 * 10, 4 * 250 * 33]);
    // The bot judges how well bob chases from it: three tremors of four stayed their whole time.
    wait(23);
    expect(guardOf(MatchEngine.view(match, now), 1)).toBe(0.25);
  });
});

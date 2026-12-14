// The tests of the match engine (game/match/). The server is the referee,
// so a race stays secret until the lobby is full, and the countdown starts
// then.

import { beforeEach, describe, expect, test } from "vitest";
import {
  AttackKind,
  Building,
  Fork,
  Format,
  Goal,
  Hero,
  Length,
  NoChase,
  NoTap,
  OpenPickaxe,
  Race,
  Upgrade,
  neutralRules,
  type LevelDef,
  type SeatView,
} from "@kingofthemine/core";
import * as MatchEngine from "../../src/game/match.ts";
import * as Rules from "../../src/game/rules.ts";
import { MG } from "../../src/game/rules.ts";

let now = 0;
let nextId = 0;
/** The seconds between a full lobby and the start, the same for every length. */
const countdown = Rules.timingsFor(Length.Short).countdown;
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

/** A match without its trolls, so that each test sees only what it tests; the troll tests put them back. */
const create = (who: string, race: Race, format = Format.Duel) => {
  const match = MatchEngine.newMatch(1, format, Length.Short, now, player(who, race));
  match.trolls = [];
  return match;
};
const join = (match: MatchEngine.MatchState, who: string, race: Race, team = -1) =>
  MatchEngine.join(match, player(who, race), team, now);

/**
 * A running 1v1 of 3 minutes between alice (seat 0) and bob (seat 1), at its
 * start, each with 100 gems: the tests count from there, whatever a match of
 * 3 minutes starts with (that has its own test).
 */
function duel(ra: Race, rb: Race): MatchEngine.MatchState {
  const match = create("alice", ra);
  join(match, "bob", rb);
  for (const one of match.seats) one.stock = 100 * MG;
  wait(countdown);
  return match;
}

const view = (match: MatchEngine.MatchState) => MatchEngine.view(match, now);
const seat = (match: MatchEngine.MatchState, i: number) => view(match).players![i]!;
const log = (match: MatchEngine.MatchState) => view(match).log!;
/** Sets the stock of the player in seat i, in gems. */
const give = (match: MatchEngine.MatchState, i: number, gems: number) => {
  match.seats[i]!.stock = gems * MG;
};

const build = (match: MatchEngine.MatchState, who: string, building: Building) =>
  MatchEngine.build(match, who, building, now);
const mine = (match: MatchEngine.MatchState, who: string, gems: number) => MatchEngine.mine(match, who, gems, now);
const attack = (match: MatchEngine.MatchState, who: string, target: number, kind: number) =>
  MatchEngine.attack(match, who, target, kind, now);
const hire = (match: MatchEngine.MatchState, who: string, hero: number) => MatchEngine.hireHero(match, who, hero, now);
const levelUp = (match: MatchEngine.MatchState, who: string, hero: number) =>
  MatchEngine.levelUpHero(match, who, hero, now);
const useHero = (match: MatchEngine.MatchState, who: string, hero: number, target = -1) =>
  MatchEngine.useHero(match, who, hero, target, now);
const surrender = (match: MatchEngine.MatchState, who: string) => MatchEngine.surrender(match, who, now);
const settle = (match: MatchEngine.MatchState) => MatchEngine.settleMatch(match, now);

beforeEach(() => {
  now = 1_000_000;
  nextId = 0;
});

describe("lobby and lifecycle", () => {
  test("a full match", () => {
    const match = create("alice", Race.Gnome);
    expect(view(match).status).toBe("lobby");
    expect(view(match).players![0]!.race).toBe(-1); // secret while the lobby is open

    join(match, "bob", Race.Goblin);
    expect(view(match).status).toBe("starting");
    expect(view(match).players!.map((seatView) => seatView.race)).toEqual([Race.Gnome, Race.Goblin]);

    wait(countdown);
    expect(view(match).status).toBe("running");

    wait(60);
    expect(seat(match, 0).stock).toBe(360_000); // 300 to start a match of 3 minutes, + 60 s × 1 g/s
    expect(seat(match, 1).stock).toBe(360_000);

    build(match, "alice", Building.Prospector); // 18 gems: 60 at 30 % in 3 minutes
    expect(seat(match, 0).stock).toBe(342_000);
    wait(10);
    expect(seat(match, 0).stock).toBe(362_300); // 10 s × (1 + 1 × 1.03) g/s

    expect(mine(match, "alice", 30_000)).toBe(30_000); // 30 gems mined by hand, in one save
    expect(seat(match, 0).stock).toBe(392_300);
    expect(() => settle(match)).toThrow("the match has not ended");

    wait(110); // 180 s in all
    expect(view(match).status).toBe("ended");
    expect(() => build(match, "alice", Building.Prospector)).toThrow("the match is not running");
    expect(() => settle(match)).toThrow("the last mined gems may still arrive");
    wait(10);
    expect(() => mine(match, "alice", 1_000)).toThrow("the match is not running");

    settle(match);
    const shown = view(match);
    expect(shown.status).toBe("settled");
    expect(shown.winner).toBe(0);
    expect(shown.summary!.map((line) => line.score)).toEqual([615_600, 480_000]); // 392.3 + 110 s × 2.03; 300 + 180 s × 1
    expect(shown.players).toBeUndefined();

    settle(match); // a second call does nothing
    expect(view(match).winner).toBe(0);
  });

  test("an identical play is a draw", () => {
    const match = duel(Race.Gnome, Race.Gnome);
    wait(310);
    settle(match);
    expect(view(match).winner).toBe(-1);
  });

  test("a lobby expires, and an empty lobby is cancelled", () => {
    const match = create("alice", Race.Gnome);
    wait(300);
    expect(view(match).status).toBe("cancelled");
    expect(() => join(match, "bob", Race.Gnome)).toThrow("this match is not open");

    const other = create("alice", Race.Gnome);
    MatchEngine.leave(other, "alice", now);
    expect(view(other).status).toBe("cancelled");
  });

  test("in a lobby, seats of different races look the same to another player", () => {
    const match = create("alice", Race.Dwarf, Format.Teams);
    join(match, "bob", Race.Gnome, 0);
    const [alice, bob] = view(match).players!;
    // Everything but who sits there: a Rock Golem's taps, a Spark Wisp's prices… stay secret.
    const secret = ({ seat: _seat, playerId: _id, name: _name, ...rest }: SeatView) => rest;
    expect(secret(alice!)).toEqual(secret(bob!));
  });

  test("the race can change while the lobby is open", () => {
    const match = create("alice", Race.Gnome);
    MatchEngine.changeRace(match, "alice", Race.Goblin, now);
    MatchEngine.changeRace(match, "alice", Race.Dwarf, now); // as often as she likes
    expect(() => MatchEngine.changeRace(match, "stranger", Race.Gnome, now)).toThrow("you do not play in this match");
    expect(() => MatchEngine.changeRace(match, "alice", 7, now)).toThrow("unknown race");

    join(match, "bob", Race.Sprite); // the lobby is full: races lock
    expect(() => MatchEngine.changeRace(match, "alice", Race.Gnome, now)).toThrow(
      "races are locked once the lobby is full",
    );
    expect(seat(match, 0).race).toBe(Race.Dwarf);
  });

  test("action guards", () => {
    const match = create("alice", Race.Gnome);
    expect(() => join(match, "alice", Race.Gnome)).toThrow("already in this match");
    join(match, "bob", Race.Gnome);
    expect(() => build(match, "alice", Building.Prospector)).toThrow("the match is not running");
    wait(countdown);
    expect(() => build(match, "stranger", Building.Prospector)).toThrow("you do not play in this match");
    expect(() => build(match, "alice", Building.CrystalForge)).toThrow("not enough gems");
    expect(() => build(match, "alice", Building.Burrow)).toThrow("unknown building");
  });

  test("invalid arguments", () => {
    expect(() => MatchEngine.newMatch(1, 9 as Format, Length.Short, now, player("alice", Race.Gnome))).toThrow(
      "unknown format",
    );
    expect(() => MatchEngine.newMatch(1, Format.Duel, 9 as Length, now, player("alice", Race.Gnome))).toThrow(
      "unknown length",
    );
    expect(() => MatchEngine.newMatch(1, Format.Duel, Length.Short, now, player("alice", 9 as Race))).toThrow(
      "unknown race",
    );
    const match = create("alice", Race.Gnome, Format.Teams);
    expect(() => join(match, "bob", Race.Gnome, 2)).toThrow("team is 0, 1 or -1");
  });

  test("values the app and the bots read", () => {
    const match = duel(Race.Gnome, Race.Goblin);
    const shown = view(match);
    expect([
      shown.ratsDuration,
      shown.raidShieldDuration,
      shown.caveInDuration,
      shown.sendFeeBP,
      shown.chaseShareBP,
    ]).toEqual([27, 18, 24, 2_000, 10_000]);
    expect([shown.maxTapsPerSecond, shown.mineWindow, shown.mineGrace]).toEqual([6, 60, 10]);
    expect(shown.endAt - shown.startAt).toBe(180);
    expect(seat(match, 0).buildingGain).toEqual([0, 1030, 5150, 30900, 0, 0, 0]); // no Deep Drill in 3 minutes // Gnome: buildings +3 %
    expect(seat(match, 1).buildingGain).toEqual([0, 1000, 5000, 30000, 0, 0, 0]);
    expect(seat(match, 0).attackTravel).toEqual([12, 15, 18]);
    expect(seat(match, 1).attackTravel).toEqual([8, 10, 12]); // Goblins travel 30 % faster
    expect(seat(match, 0).protection).toBe(0);
    build(match, "alice", Building.Strongbox);
    expect(seat(match, 0).protection).toBe(3_000);
  });

  test("a read never changes the match", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    attack(match, "alice", 1, AttackKind.Raid);
    wait(15);
    const before = structuredClone(match);
    expect(seat(match, 1).stock).toBe(86_250); // the raid shows before anyone acts
    expect(match).toEqual(before);
  });
});

describe("the values of the rules in the view", () => {
  test("the view carries every limit and share the app shows, so the app copies no rule", () => {
    const shown = view(duel(Race.Gnome, Race.Goblin));
    expect(shown).toMatchObject({
      minSend: Rules.MinSend,
      interceptShareBP: Rules.InterceptShareBP,
      trollLootBP: Rules.TrollLootBP,
      craftMineBP: Rules.CraftMineBP,
      caveInRefundBP: Rules.CaveInRefundBP,
      maxInFlight: Rules.MaxInFlight,
      // The multipliers the app writes as "×2", the Guard posts' taps and the moves a request may carry.
      milestoneBP: Rules.MilestoneBP,
      overtimeBP: Rules.OvertimeBP,
      gemFeverBP: Rules.GemFeverBP,
      overdriveBP: Rules.OverdriveBP,
      workshopLengths: [Length.Medium, Length.Long],
      guardTapEvery: Rules.GuardTapEvery,
      guardTapBP: Rules.GuardTapBP,
      maxMoves: Rules.MaxMoves,
    });
    expect(shown.intruders[AttackKind.Rats]).toBe(Rules.intruderSpec(AttackKind.Rats).count);
    expect(shown.intruders[AttackKind.Raid]).toBe(Rules.intruderSpec(AttackKind.Raid).count);
    expect(shown.intruders[AttackKind.Convoy]).toBe(0); // a convoy brings no intruder
    expect(shown.intruders[AttackKind.Intercept]).toBe(0);
  });
});

describe("mining and upgrades", () => {
  test("the tapping bank", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    expect(() => mine(match, "alice", 0)).toThrow("mine at least one milli-gem");
    expect(mine(match, "alice", 3_000)).toBe(0); // no tapping time in hand at the start

    wait(10); // 10 s of tapping in hand
    expect(mine(match, "alice", 3_192)).toBe(3_192); // 6 taps of 0.532 gems (Sprite)
    expect(mine(match, "bob", 10_000)).toBe(10_000); // 20 taps of half a gem
    expect(seat(match, 0).stock).toBe(113_192);
    expect(seat(match, 1).stock).toBe(120_000);
    expect(seat(match, 0).tapGain).toBe(532);
    expect([seat(match, 0).minedAt, seat(match, 0).mineBank]).toEqual([now, 9_000]); // 1 s of 10 used
    expect(seat(match, 0).mineBankTaps).toBe(54); // 9 s of 6 taps: what a chase can spend
    expect(mine(match, "alice", 1_000_000)).toBe(28_728); // the 9 s left: 54 taps of 0.532 gems
    expect(mine(match, "alice", 1_000)).toBe(0);

    MatchEngine.upgrade(match, "alice", Upgrade.Pickaxe, now); // 15 gems: 50 at 30 % in 3 minutes
    let me = seat(match, 0);
    expect(me.stock).toBe(126_920);
    expect(me.upgrades).toEqual([1, 0]);
    expect(me.upgradeCost).toEqual([24_000, 45_000]); // 80 and 150 at 30 %
    expect(me.tapGain).toBe(1_065);
    expect(me.tapGainAfter).toEqual([1_597, 1_065]); // the Instinct shares the buildings' mining: none yet, the Burrow does not count

    wait(5);
    expect(mine(match, "alice", 100_000)).toBe(31_950); // no more than tapping could mine: 5 s × 6 × 1.065 gems
    expect(seat(match, 0).stock).toBe(163_870);

    wait(5);
    expect(mine(match, "alice", 1_000)).toBe(1_000);
    expect(() => MatchEngine.upgrade(match, "alice", 2, now)).toThrow("unknown upgrade");

    wait(100); // the bank holds a minute at most
    // 60 s × 6 taps × 1.065 gems, less one milli-gem: the bank kept a few seconds from before, worth a little less once rounded.
    expect(mine(match, "alice", 1_000_000)).toBe(383_399);
    me = seat(match, 0);
    expect(me.mineBank).toBe(0);
  });

  // A cheat to refuse: keep a minute of taps, buy a Pickaxe, then claim the
  // minute at the new price of a tap.
  test("taps kept for later are paid at what a tap was worth when they came", () => {
    const match = duel(Race.Gnome, Race.Gnome);
    wait(60); // a minute of taps in hand, at half a gem each
    MatchEngine.upgrade(match, "alice", Upgrade.Pickaxe, now); // from now on, a tap is worth a gem
    expect(seat(match, 0).tapGain).toBe(1_000);
    expect(mine(match, "alice", 1_000_000)).toBe(180_000); // 60 s × 6 taps × half a gem, not × 1
    wait(10);
    expect(mine(match, "alice", 1_000_000)).toBe(60_000); // the taps after the Pickaxe: 10 s × 6 × 1 gem
  });

  test("a bank half spent keeps the worth of what is left", () => {
    const match = duel(Race.Gnome, Race.Gnome);
    wait(10); // 30 taps worth 30 gems
    expect(mine(match, "alice", 15_000)).toBe(15_000);
    expect(seat(match, 0).mineBank).toBe(5_000);
    MatchEngine.upgrade(match, "alice", Upgrade.Pickaxe, now);
    expect(mine(match, "alice", 1_000_000)).toBe(15_000); // the 5 s left, still at 1 gem a tap
  });

  test("the last save may come after the end", () => {
    const match = duel(Race.Gnome, Race.Gnome);
    wait(150);
    expect(mine(match, "alice", 30_000)).toBe(30_000);
    wait(30);
    expect(view(match).status).toBe("ended");
    wait(5);
    // 50 s were left after the first save, and the bank filled for 30 s until the end, not after: a minute at most.
    expect(mine(match, "alice", 1_000_000)).toBe(180_000);
    expect(mine(match, "alice", 1_000)).toBe(0);
    wait(5);
    settle(match);
    expect(view(match).summary![0]!.score).toBe(490_000); // 100 + 180 s × 1 + 30 + 180
  });
});

describe("attacks and intruders", () => {
  test("attacks and Guard posts cost what the upgrades add to the taps, as production does", () => {
    const match = duel(Race.Goblin, Race.Goblin);
    expect(seat(match, 0).attackCost[AttackKind.Rats]).toBe(38_000); // 30 + 8 s × 1 g/s
    expect(seat(match, 0).nextCost[Building.GuardPost]).toBe(65_000); // 50 + 15 s × 1 g/s
    give(match, 0, 1_000);
    MatchEngine.upgrade(match, "alice", Upgrade.Pickaxe, now); // half a gem more a tap: 3 g/s at 6 taps a second
    expect(seat(match, 0).attackCost[AttackKind.Rats]).toBe(62_000); // 30 + 8 s × (1 + 3) g/s
    expect(seat(match, 0).nextCost[Building.GuardPost]).toBe(110_000); // 50 + 15 s × (1 + 3) g/s
    attack(match, "alice", 1, AttackKind.Rats);
    expect(seat(match, 0).stock).toBe(1_000_000 - 15_000 - 62_000); // the price shown is the price paid
  });

  test("rats land as six rats, each eating a share until chased or gone", () => {
    const match = duel(Race.Sprite, Race.Gnome); // both produce 1 g/s; bob's tap yields half a gem
    expect(seat(match, 0).ratsLoss).toEqual([0, 250]);
    attack(match, "alice", 1, AttackKind.Rats); // 30 + 8 s × 1 g/s = 38 gems
    expect(seat(match, 0).stock).toBe(62_000);
    expect(view(match).incoming![0]).toMatchObject({ id: 1, kind: 0, from: 0, to: 1, arriveAt: now + 12 });
    expect(() => attack(match, "alice", 1, AttackKind.Rats)).toThrow("this attack is cooling down");

    wait(12); // the rats land; the read applies them
    expect([seat(match, 0).rate, seat(match, 1).rate]).toEqual([1_250, 750]);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "rats", from: 0, to: 1, amount: 250 }));
    expect(view(match).incoming).toEqual([]);
    // 38 gems of attack against a half-gem tap: 12 taps a rat.
    expect(view(match).intrusions![0]).toMatchObject({
      id: 1,
      kind: AttackKind.Rats,
      from: 0,
      to: 1,
      landedAt: now,
      until: now + 27,
      maxHealth: 120_000,
      health: [120_000, 120_000, 120_000, 120_000, 120_000, 120_000],
      share: [42, 42, 42, 42, 41, 41],
      overAt: 0,
    });

    wait(27); // nobody chased them: they leave
    expect(seat(match, 0).stock).toBe(107_750); // 62 + 12 s × 1 + 27 s × 1.25
    expect(seat(match, 1).stock).toBe(132_250); // 100 + 12 s × 1 + 27 s × 0.75
    expect(view(match).intrusions![0]).toMatchObject({ overAt: now, taken: 6_750, potential: 6_750 });
  });

  test("the view ranks a mine's intrusions in the order they are chased: thieves before rats", () => {
    const match = duel(Race.Sprite, Race.Gnome);
    attack(match, "alice", 1, AttackKind.Rats);
    attack(match, "alice", 1, AttackKind.Raid);
    wait(15); // the rats landed 3 s ago, the thieves now
    const [rats, thieves] = view(match).intrusions!;
    expect(rats).toMatchObject({ kind: AttackKind.Rats, urgency: 1 });
    expect(thieves).toMatchObject({ kind: AttackKind.Raid, urgency: 0 });
  });

  test("taps from the mining bank chase a rat out; it stops eating at once", () => {
    const match = duel(Race.Sprite, Race.Gnome);
    wait(4); // bob keeps 4 s of taps in hand before the rats leave
    attack(match, "alice", 1, AttackKind.Rats);
    wait(12); // they land; bob has 16 s of tapping in his bank: 96 taps
    expect(() => MatchEngine.chase(match, "bob", 1, -1, 1, now)).toThrow("unknown intruder");
    expect(() => MatchEngine.chase(match, "bob", 1, 0, 0, now)).toThrow("tap at least once");
    expect(MatchEngine.chase(match, "bob", 1, 0, 4, now)).toBe(4); // 4 of the 12 taps the first rat takes
    expect(view(match).intrusions![0]!.health[0]).toBe(80_000);
    expect(MatchEngine.chase(match, "bob", 1, 0, 20, now)).toBe(8); // only what it still needs
    expect(view(match).intrusions![0]!.chasedAt[0]).toBe(now);
    expect([seat(match, 0).rate, seat(match, 1).rate]).toEqual([1_208, 792]); // its 0.042 g/s come back
    expect(MatchEngine.chase(match, "bob", 1, 0, 1, now)).toBe(0); // gone already: a late tap counts for nothing
    expect(MatchEngine.chase(match, "alice", 1, 1, 1, now)).toBe(0); // not in her mine
    expect(seat(match, 1).mineBank).toBe(13_999); // 12 taps: 2 s of tapping

    for (let i = 1; i < 6; i++) MatchEngine.chase(match, "bob", 1, i, 12, now);
    expect([seat(match, 0).rate, seat(match, 1).rate]).toEqual([1_000, 1_000]);
    expect(view(match).intrusions![0]).toMatchObject({ overAt: now, taken: 0, potential: 6_750 });
    expect(match.seats[1]!.tally![MatchEngine.Stat.Chased]).toBe(6);
    // The bank holds 6 taps a second: a player who just mined it all has few taps to chase with.
    expect(seat(match, 1).mineBank).toBe(3_999);
  });

  test("a raid: thieves carry the loot to the bridge, and each one caught drops its sack", () => {
    const match = duel(Race.Sprite, Race.Gnome);
    expect(seat(match, 0).raidLoot).toEqual([0, 28_750]); // 25 % of bob's 115 gems at arrival
    attack(match, "alice", 1, AttackKind.Raid); // 40 + 12 s × 1 g/s = 52 gems
    expect(seat(match, 0).stock).toBe(48_000);
    wait(15);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 28_750 }));
    expect(seat(match, 1).stock).toBe(86_250); // the thieves took 28.75 gems at once
    expect(seat(match, 0).stock).toBe(63_000); // the loot is on its way
    const intrusion = view(match).intrusions![0]!;
    expect(intrusion).toMatchObject({
      kind: AttackKind.Raid,
      until: now + 8,
      maxHealth: 120_000,
      share: [5_750, 5_750, 5_750, 5_750, 5_750],
    });
    expect(match.events.length).toBe(1); // reads never write
    expect(match.seats[1]!.stock).toBe(100_000);

    // Another raid now would land inside the 18 s shield.
    match.seats[0]!.stock += 1_000_000 * MG;
    match.seats[0]!.cooldowns[1] = 0;
    attack(match, "alice", 1, AttackKind.Raid);

    MatchEngine.chase(match, "bob", intrusion.id, 0, 12, now);
    MatchEngine.chase(match, "bob", intrusion.id, 1, 12, now); // two thieves caught
    expect(seat(match, 1).stock).toBe(97_750);
    wait(8); // the three others cross the bridge
    expect(log(match)).toContainEqual(
      expect.objectContaining({ what: "raid_escaped", from: 0, to: 1, amount: 17_250 }),
    );
    expect(seat(match, 0).stock).toBe(1_000_000_000 + 63_000 - 52_000 + 8_000 + 17_250);
    expect(view(match).intrusions![0]).toMatchObject({ overAt: now, taken: 17_250, potential: 28_750 });
    MatchEngine.resolveUntil(match, now);
    expect(match.seats[0]!.tally![MatchEngine.Stat.Stolen]).toBe(17_250);
    expect(match.seats[1]!.tally![MatchEngine.Stat.Lost]).toBe(17_250);
    expect(match.seats[1]!.tally![MatchEngine.Stat.Chased]).toBe(2);

    wait(7);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "raid_blocked", from: 0, to: 1 }));
  });

  test("thieves still in the mine at the end drop their sacks", () => {
    const match = duel(Race.Sprite, Race.Gnome);
    wait(160);
    attack(match, "alice", 1, AttackKind.Raid);
    wait(15); // it lands 5 s before the end; thieves need 8
    const loot = view(match).intrusions![0]!.share.reduce((sum, share) => sum + share, 0);
    const before = seat(match, 1).stock;
    wait(5);
    expect(view(match).status).toBe("ended");
    expect(seat(match, 1).stock).toBe(before + 5_000 + loot);
    expect(log(match).some((entry) => entry.what === "raid_escaped")).toBe(false);
  });

  test("a strongbox protects the stock", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    expect([seat(match, 1).protection, seat(match, 1).protectionNext]).toEqual([0, 3_600]);
    build(match, "bob", Building.Strongbox); // 30 gems (100 at 30 % in 3 minutes): 70 left
    attack(match, "alice", 1, AttackKind.Raid);
    wait(15);
    expect(seat(match, 1).stock).toBe(71_400); // 85 gems, 36 % protected: 25 % of 54.4 is 13.6
  });

  test("rats count the gems they divert while they run; a Hunt cuts them short", () => {
    const match = duel(Race.Sprite, Race.Dwarf); // both produce 1 g/s
    attack(match, "alice", 1, AttackKind.Rats);
    wait(12 + 27); // they land, then run 27 s at 0.25 g/s
    MatchEngine.resolveUntil(match, now);
    expect(match.seats[0]!.tally![MatchEngine.Stat.Stolen]).toBe(6_750);
    expect(match.seats[1]!.tally![MatchEngine.Stat.Lost]).toBeGreaterThan(0);
    mine(match, "bob", 5_000);
    expect(match.seats[1]!.tally![MatchEngine.Stat.HandMined]).toBeGreaterThan(0);

    const sprite = duel(Race.Sprite, Race.Dwarf);
    give(sprite, 1, 10_000);
    hire(sprite, "bob", Hero.FerretBreeder);
    attack(sprite, "alice", 1, AttackKind.Rats);
    wait(12 + 10);
    useHero(sprite, "bob", Hero.FerretBreeder); // after 10 s of rats
    wait(40);
    MatchEngine.resolveUntil(sprite, now);
    expect(sprite.seats[0]!.tally![MatchEngine.Stat.Stolen]).toBe(2_500);
  });

  test("attack guards", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    expect(() => attack(match, "alice", 0, AttackKind.Rats)).toThrow("attack an opponent");
    expect(() => attack(match, "alice", 5, AttackKind.Rats)).toThrow("unknown target");
    expect(() => attack(match, "alice", 1, 9)).toThrow("unknown attack kind");
    give(match, 0, 30);
    expect(() => attack(match, "alice", 1, AttackKind.Rats)).toThrow("not enough gems"); // 38
    wait(170); // 10 s before the end, and a raid travels 15 s
    expect(() => attack(match, "alice", 1, AttackKind.Raid)).toThrow("the attack would arrive after the end");
  });
});

describe("cave-ins and their rocks", () => {
  test("a cave-in stops a copy of the most productive building until its last rock is chased", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 1, 5_000);
    build(match, "bob", Building.Prospector);
    build(match, "bob", Building.MineShaft); // bob: 1 + 1 + 5 = 7 g/s
    give(match, 0, 1_000);
    expect(seat(match, 0).caveInLoss).toEqual([0, 5_000]); // a Mine Shaft
    attack(match, "alice", 1, AttackKind.CaveIn); // 40 + 8 s × 1 g/s
    expect(seat(match, 0).stock).toBe(952_000);
    expect(view(match).incoming![0]).toMatchObject({ kind: AttackKind.CaveIn, from: 0, to: 1, arriveAt: now + 18 });
    expect(() => attack(match, "alice", 1, AttackKind.CaveIn)).toThrow("this attack is cooling down");
    wait(18);
    expect(seat(match, 1).rate).toBe(2_000); // the Mine Shaft stops, for 24 s at most
    expect(log(match).at(-1)).toMatchObject({ what: "cave_in", from: 0, to: 1, amount: 5_000 });
    expect(seat(match, 0).caveInLoss[1]).toBe(1_000); // the next would take the Prospector
    expect(seat(match, 1).effects).toEqual([
      { start: now, end: now + 24, delta: -5_000, source: 1, building: Building.MineShaft },
    ]);
    // 48 gems against a half-gem tap, over 4 rocks: 24 taps each, the most; a Dwarf's tap counts 1.3, so 19 of his.
    const intrusion = view(match).intrusions![0]!;
    expect(intrusion).toMatchObject({
      kind: AttackKind.CaveIn,
      building: Building.MineShaft,
      loss: 5_000,
      maxHealth: 240_000,
    });
    for (const i of [0, 1, 2]) expect(MatchEngine.chase(match, "bob", intrusion.id, i, 19, now)).toBe(19);
    expect(seat(match, 1).rate).toBe(2_000); // it runs again only when the last rock goes
    MatchEngine.chase(match, "bob", intrusion.id, 3, 19, now);
    expect(seat(match, 1).rate).toBe(7_000);
    expect(view(match).intrusions![0]).toMatchObject({ overAt: now, taken: 0, potential: 120_000 });
  });

  test("a cave-in can drop a mine below a milestone", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    match.seats[1]!.buildings[Building.Prospector] = 7; // ×2 at 7 in 3 minutes: 7 × 1 × 2 = 14 g/s
    give(match, 0, 1_000);
    expect(seat(match, 0).caveInLoss[1]).toBe(8_000); // 6 left, under the milestone: 6 g/s
  });

  test("a cave-in finds no building, and gives half its cost back", () => {
    const match = duel(Race.Gnome, Race.Goblin);
    give(match, 0, 1_000);
    attack(match, "alice", 1, AttackKind.CaveIn); // (40 + 8) × 1.25 for a Gnome
    expect(seat(match, 0).stock).toBe(940_000);
    wait(24);
    expect(log(match).at(-1)).toMatchObject({ what: "cave_in_empty", from: 0, to: 1, amount: 30_000 });
    expect(seat(match, 0).stock).toBe(994_000); // 940 + 24 s × 1 g/s + 30
    expect(view(match).intrusions).toEqual([]);
  });

  test("a Hunt chases the rats and thieves, not the rocks", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 0, 2_000);
    give(match, 1, 5_000);
    build(match, "bob", Building.MineShaft);
    hire(match, "bob", Hero.FerretBreeder);
    attack(match, "alice", 1, AttackKind.CaveIn);
    attack(match, "alice", 1, AttackKind.Rats);
    wait(24);
    expect(seat(match, 1).heroes[Hero.FerretBreeder]!.value).toBe(6); // six rats
    useHero(match, "bob", Hero.FerretBreeder);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "hunt", from: 1, to: 1, amount: 6 }));
    expect(seat(match, 1).effects.map((effect) => effect.building)).toEqual([Building.MineShaft]);
  });
});

describe("traps and Guard posts", () => {
  test("a trap cuts the target's mining while it stays; chasing it ends the cut", () => {
    const match = duel(Race.Sprite, Race.Gnome); // both produce 1 g/s
    expect(() => MatchEngine.attack(match, "alice", 1, AttackKind.Trap, now, 3)).toThrow("unknown trap setting");
    MatchEngine.attack(match, "alice", 1, AttackKind.Trap, now, 0); // a Jaw trap: 20 + 5 s × 1 g/s
    expect(seat(match, 0).stock).toBe(75_000);
    expect(view(match).incoming![0]).toMatchObject({ kind: AttackKind.Trap, setting: 0, arriveAt: now + 12 });
    // What alice's next trap would take bob to clear, by setting; nothing for her own seat.
    expect(view(match).players![0]!.trapTaps).toEqual([[], [12, 24, 36]]);
    // What it would cut from bob's production, by setting, from his rate now; the app shows it as is.
    expect(view(match).players![0]!.trapLoss).toEqual([
      [],
      [0, 1, 2].map((setting) => Rules.applyBP(1_000, Rules.trapSetting(setting, Length.Short).cutBP)),
    ]);
    expect(view(match).players![0]!.trapLoss[1]![0]).toBe(600);
    wait(12);
    expect([seat(match, 0).rate, seat(match, 1).rate]).toEqual([1_000, 400]); // −60 %, and nothing for alice
    expect(log(match).at(-1)).toMatchObject({ what: "trap", from: 0, to: 1, amount: 600 });
    // 25 gems against a half-gem tap: 50 taps, capped at 24, halved for a Jaw trap; it stays 20 s × 0.75.
    expect(view(match).intrusions![0]).toMatchObject({
      kind: AttackKind.Trap,
      setting: 0,
      until: now + 15,
      maxHealth: 120_000,
      share: [600],
    });
    wait(4);
    expect(MatchEngine.chase(match, "bob", 1, 0, 18, now)).toBe(12);
    expect(seat(match, 1).rate).toBe(1_000);
    expect(view(match).intrusions![0]).toMatchObject({ overAt: now, taken: 2_400, potential: 9_000 });
  });

  test("a Guard post taps the most urgent intruder once a second; 3 at most, priced on production", () => {
    const match = duel(Race.Sprite, Race.Gnome);
    give(match, 1, 10_000);
    expect(seat(match, 1).nextCost[Building.GuardPost]).toBe(65_000); // 50 + 15 s × 1 g/s
    build(match, "bob", Building.GuardPost);
    expect(seat(match, 1).buildings[Building.GuardPost]).toBe(1);
    attack(match, "alice", 1, AttackKind.Trap); // a Jaw trap: 12 taps
    wait(12);
    expect(view(match).intrusions![0]!.health).toEqual([120_000]);
    wait(3);
    expect(view(match).intrusions![0]!.health).toEqual([60_000]); // one tap a second, worth two
    wait(3);
    expect(view(match).intrusions![0]).toMatchObject({ health: [0], overAt: now });
    expect(seat(match, 1).rate).toBe(1_000);
    build(match, "bob", Building.GuardPost);
    build(match, "bob", Building.GuardPost);
    expect(seat(match, 1).nextCost[Building.GuardPost]).toBe(0);
    expect(() => build(match, "bob", Building.GuardPost)).toThrow("3 Guard posts at most");
  });
});

describe("the tunnel troll", () => {
  /** A duel with its trolls, each player with 100 gems, as in duel(). */
  const withTrolls = () => {
    const match = MatchEngine.newMatch(1, Format.Duel, Length.Short, now, player("alice", Race.Gnome));
    join(match, "bob", Race.Gnome);
    for (const one of match.seats) one.stock = 100 * MG;
    wait(countdown);
    return match;
  };

  test("it comes out at a quarter of the match; its chest goes to those who hit it", () => {
    const match = withTrolls();
    const start = now;
    expect(view(match).trolls).toEqual([
      { at: start + 45, until: start + 75, hp: -1, maxHp: 0, chest: 0, damage: [], over: false },
      { at: start + 135, until: start + 165, hp: -1, maxHp: 0, chest: 0, damage: [], over: false },
    ]);
    expect(() => MatchEngine.hitTroll(match, "alice", 3, now)).toThrow("there is no troll to hit");
    wait(45);
    // 2 players: 180 hits; its chest: 100 gems and 30 s of their 2 g/s.
    expect(view(match).trolls![0]).toMatchObject({ hp: 180, maxHp: 180, chest: 160_000, damage: [0, 0] });
    expect(log(match).at(-1)).toMatchObject({ what: "troll_up", amount: 160_000 });
    wait(15); // a minute of taps in hand, the most a bank holds
    expect(MatchEngine.hitTroll(match, "alice", 120, now)).toBe(120);
    expect(MatchEngine.hitTroll(match, "bob", 180, now)).toBe(60); // only 60 were left
    expect(log(match).at(-1)).toMatchObject({ what: "troll_down", from: 1, amount: 160_000 });
    // alice: 160 gems at 60 s, plus 2/3 of the chest; bob: 1/3.
    expect(seat(match, 0).stock).toBe(160_000 + 106_666);
    expect(seat(match, 1).stock).toBe(160_000 + 53_333);
    expect(seat(match, 1).mineBank).toBe(50_000); // 60 hits took 10 s of taps, which do not mine
  });

  test("a troll that stays takes from the player who hit it least", () => {
    const match = withTrolls();
    wait(45);
    wait(5);
    MatchEngine.hitTroll(match, "alice", 3, now);
    wait(25); // the troll leaves at 75 s
    expect(log(match).at(-1)).toMatchObject({ what: "troll_pillage", to: 1, amount: 26_250 }); // 15 % of bob's 175 gems
    expect(seat(match, 1).stock).toBe(148_750);
  });
});

describe("team play", () => {
  test("an express send gives a teammate 80 %", () => {
    const match = create("a1", Race.Goblin, Format.Teams);
    join(match, "a2", Race.Gnome, 0);
    join(match, "b1", Race.Dwarf, 1);
    join(match, "b2", Race.Dwarf, 1);
    wait(countdown);
    expect(MatchEngine.send(match, "a1", 1, 50_000, now)).toBe(40_000);
    expect(seat(match, 0).stock).toBe(250_000); // 300 to start, less the 50 sent
    expect(seat(match, 1).stock).toBe(340_000);
    expect(log(match).at(-1)).toMatchObject({ what: "send", from: 0, to: 1, amount: 40_000 });
    expect(seat(match, 0).sendReadyAt).toBe(now + 18);
    expect(() => MatchEngine.send(match, "a1", 1, 10_000, now)).toThrow("sending is cooling down");
    expect(() => MatchEngine.send(match, "a2", 2, 10_000, now)).toThrow("send only to a teammate");
    expect(() => MatchEngine.send(match, "a2", 1, 10_000, now)).toThrow("send only to a teammate");
    expect(() => MatchEngine.send(match, "a2", 0, 500, now)).toThrow("send 1 gem at least");
    expect(() => MatchEngine.send(match, "a2", 0, 900_000, now)).toThrow("not enough gems");
  });

  test("a convoy is cheaper, but slow, and the other team can intercept it", () => {
    const match = create("a1", Race.Gnome, Format.Teams);
    join(match, "a2", Race.Gnome, 0);
    join(match, "b1", Race.Sprite, 1);
    join(match, "b2", Race.Dwarf, 1);
    wait(countdown);
    give(match, 0, 1_000);
    give(match, 2, 1_000);
    expect(MatchEngine.send(match, "a1", 1, 500_000, now, true)).toBe(460_000); // 8 % lost
    const convoy = MatchEngine.view(match, now).incoming![0]!;
    expect(convoy).toMatchObject({
      kind: AttackKind.Convoy,
      from: 0,
      to: 1,
      gems: 460_000,
      interceptGems: 230_000, // what an interception would steal
      arriveAt: now + 15,
    }); // everyone sees it
    expect(() => MatchEngine.intercept(match, "a2", convoy.id, now)).toThrow("intercept the other team's convoys");
    MatchEngine.intercept(match, "b1", convoy.id, now); // as much as a raid: 40 + 12 s × 1 g/s
    expect(seat(match, 2).stock).toBe(948_000);
    expect(MatchEngine.view(match, now).incoming![0]).toMatchObject({
      kind: AttackKind.Intercept,
      from: 2,
      to: 1,
      convoy: convoy.id,
      arriveAt: now + 7,
    }); // it lands first
    wait(7);
    expect(log(match).at(-1)).toMatchObject({ what: "intercept", from: 2, to: 1, amount: 230_000 }); // half of it
    wait(8);
    expect(log(match).at(-1)).toMatchObject({ what: "convoy", from: 0, to: 1, amount: 230_000 });

    // Launched too late, an interception cannot catch the convoy.
    wait(14);
    MatchEngine.send(match, "a1", 1, 100_000, now, true);
    const next = MatchEngine.view(match, now).incoming![0]!.id;
    wait(8);
    expect(() => MatchEngine.intercept(match, "b2", next, now)).toThrow("too late to catch this convoy");
  });

  test("a fake convoy looks like a real one, carries nothing, and costs its interceptor", () => {
    const match = create("a1", Race.Gnome, Format.Teams);
    join(match, "a2", Race.Gnome, 0);
    join(match, "b1", Race.Sprite, 1);
    join(match, "b2", Race.Dwarf, 1);
    wait(countdown);
    give(match, 0, 1_000);
    give(match, 2, 1_000);
    expect(seat(match, 0).decoyCost).toBe(38_000); // 30 + 8 s × 1 g/s
    expect(MatchEngine.decoy(match, "a1", 1, 500_000, now)).toBe(460_000); // what a convoy of 500 gems would show
    expect(seat(match, 0).stock).toBe(962_000); // only its price leaves
    const fake = MatchEngine.view(match, now).incoming![0]!;
    expect(fake).toMatchObject({ kind: AttackKind.Convoy, from: 0, to: 1, gems: 460_000, arriveAt: now + 15 });
    expect(Object.keys(fake)).not.toContain("decoy"); // nothing in the view tells it apart
    expect(() => MatchEngine.decoy(match, "a1", 1, 100_000, now)).toThrow("fake convoys are cooling down");
    MatchEngine.send(match, "a1", 1, 100_000, now, true); // a real convoy can leave with it
    expect(() => MatchEngine.decoy(match, "a2", 0, 5_000_000, now)).toThrow(
      "a fake convoy cannot show more than you hold",
    );
    MatchEngine.intercept(match, "b1", fake.id, now); // as much as a raid: 52 gems
    expect(seat(match, 2).stock).toBe(948_000);
    wait(7);
    expect(log(match).at(-1)).toMatchObject({ what: "intercept_decoy", from: 2, to: 1, amount: 0 });
    const before = seat(match, 1).stock;
    wait(8);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "decoy", from: 0, to: 1, amount: 460_000 }));
    expect(seat(match, 1).stock).toBe(before + 8_000 + 92_000); // 8 s of the Burrow, and the real convoy alone
    expect(() => MatchEngine.decoy(match, "a1", 2, 10_000, now)).toThrow("send only to a teammate");
  });

  test("in a duel there is nobody to send to", () => {
    const match = duel(Race.Gnome, Race.Gnome);
    expect(() => MatchEngine.send(match, "alice", 1, 10_000, now)).toThrow("send only to a teammate");
  });
});

describe("surrender", () => {
  test("in a duel, attacks still travelling never land", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    wait(40);
    attack(match, "alice", 1, AttackKind.Raid); // 140 − 52 = 88; lands at +55
    wait(10);
    surrender(match, "bob"); // bob leads with 150 gems, but gives up
    expect(view(match).status).toBe("ended");
    expect(view(match).surrenderTeam).toBe(1);
    expect(() => build(match, "alice", Building.Prospector)).toThrow("the match is not running");
    wait(30);
    settle(match);
    const shown = view(match);
    expect(shown.winner).toBe(0);
    expect(shown.summary!.map((line) => line.score)).toEqual([98_000, 150_000]); // alice: 88 + 10 s × 1 g/s
  });

  test("before the start", () => {
    const match = create("alice", Race.Gnome);
    expect(() => surrender(match, "alice")).toThrow("nothing to surrender"); // in the lobby, leave instead
    join(match, "bob", Race.Goblin);
    surrender(match, "alice"); // dodging after seeing the opponent costs a loss
    wait(Rules.MineGrace);
    settle(match);
    expect(view(match).winner).toBe(1);
  });

  test("in 2v2, the whole team must give up", () => {
    const match = create("a1", Race.Gnome, Format.Teams);
    join(match, "a2", Race.Gnome, 0);
    expect(() => join(match, "b1", Race.Gnome, 0)).toThrow("this team is full");
    join(match, "b1", Race.Gnome, 1);
    join(match, "b2", Race.Gnome, 1);
    expect(view(match).status).toBe("starting");
    wait(countdown);
    attack(match, "a1", 3, AttackKind.Rats); // the attacker picks one of the two opponents
    expect(() => attack(match, "a1", 1, AttackKind.Raid)).toThrow("attack an opponent"); // a2 is a teammate
    surrender(match, "b1");
    expect(view(match).status).toBe("running");
    expect(() => surrender(match, "b1")).toThrow("already surrendered");
    surrender(match, "b2");
    expect(view(match).surrenderTeam).toBe(1);
    wait(10);
    settle(match);
    expect(view(match).winner).toBe(0);
  });

  test("in 2v2, a team's bots do not vote: they give up with its players", () => {
    const bot = (address: string): MatchEngine.Joiner => ({ ...player(address, Race.Goblin), bot: true });
    const match = create("alice", Race.Gnome, Format.Teams);
    MatchEngine.join(match, bot("flint"), 0, now);
    MatchEngine.join(match, bot("grit"), 1, now);
    MatchEngine.join(match, bot("moss"), 1, now);
    wait(countdown);
    surrender(match, "alice");
    expect(view(match).status).toBe("ended");
    expect(view(match).surrenderTeam).toBe(0);
    expect(match.seats[0]!.surrenderedAt).toBe(now);
    expect(match.seats[1]!.surrendered).toBe(false); // flint followed without a vote of its own
    expect(view(match).players!.map((seatView) => !!seatView.bot)).toEqual([false, true, true, true]); // the app tells who votes
  });
});

describe("prices by length", () => {
  test("a match shows and takes the prices of its length", () => {
    const short = create("alice", Race.Goblin);
    join(short, "bob", Race.Goblin);
    const medium = MatchEngine.newMatch(2, Format.Duel, Length.Medium, now, player("carol", Race.Goblin));
    medium.trolls = [];
    MatchEngine.join(medium, player("dave", Race.Goblin), -1, now);
    wait(countdown);
    const at = (match: MatchEngine.MatchState) => MatchEngine.view(match, now).players![0]!;
    expect([at(short).nextCost[Building.Prospector], at(short).hireCost, at(short).upgradeCost]).toEqual([
      18_000,
      45_000,
      [15_000, 45_000],
    ]); // 30 % in 3 minutes
    expect([at(medium).nextCost[Building.Prospector], at(medium).hireCost, at(medium).upgradeCost]).toEqual([
      36_000,
      90_000,
      [30_000, 90_000],
    ]); // 60 % in 5 minutes
    MatchEngine.build(short, "alice", Building.Prospector, now);
    MatchEngine.build(medium, "carol", Building.Prospector, now);
    // 300 gems to start in 3 minutes, 500 in 5, less the Prospector.
    expect([at(short).stock, at(medium).stock]).toEqual([282_000, 464_000]);
    // The Prospectors' first milestone: 7 in 3 minutes, 10 in 5.
    expect([at(short).nextMilestone[Building.Prospector], at(medium).nextMilestone[Building.Prospector]]).toEqual([
      7, 10,
    ]);
  });
});

describe("heroes", () => {
  test("hire and level up", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    let me = seat(match, 0);
    expect([view(match).maxHeroes, view(match).maxHeroLevel]).toEqual([3, 5]);
    expect(me.hireCost).toBe(45_000); // 150 at 30 % in 3 minutes
    expect(me.milestone).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(me.nextMilestone).toEqual([0, 7, 10, 10, 0, 0, 0]); // Prospectors at 7 in 3 minutes
    // Before hiring, a hero shows its level-1 values: the Foreman's Overtime.
    expect(me.heroes[0]).toEqual({
      level: 0,
      blockedUntil: 0,
      readyAt: 0,
      until: 0,
      levelCost: 0,
      passive: 1000,
      passiveNext: 1125,
      duration: 9,
      durationNext: 9,
      cooldown: 54,
      cooldownNext: 54,
      value: 0, // Overtime does not last longer with the levels
    });

    give(match, 0, 40);
    expect(() => hire(match, "alice", Hero.Foreman)).toThrow("not enough gems");
    give(match, 0, 10_000);
    hire(match, "alice", Hero.Foreman);
    expect(() => hire(match, "alice", Hero.Foreman)).toThrow("this hero is already hired");
    me = seat(match, 0);
    expect(me.hireCost).toBe(180_000);
    expect(me.heroes[0]!.level).toBe(1);
    expect(me.heroes[0]!.levelCost).toBe(90_000); // an economy hero's levels cost twice as much: 300 at 30 %

    levelUp(match, "alice", Hero.Foreman); // 90
    hire(match, "alice", Hero.Engineer); // 180 (600)
    hire(match, "alice", Hero.Sentinel); // 720 (2400)
    expect(() => hire(match, "alice", Hero.Pilferer)).toThrow("no room left in the tavern");
    me = seat(match, 0);
    expect(me.stock).toBe(8_965_000); // 10000 − 45 − 90 − 180 − 720
    expect(me.hireCost).toBe(0);
    expect(me.heroes[0]!.level).toBe(2);
    expect(me.heroes[1]!.levelCost).toBe(90_000); // the Engineer, hired second, levels at the Foreman's price

    expect(() => levelUp(match, "alice", Hero.Pilferer)).toThrow("hire this hero first");
    expect(() => useHero(match, "alice", Hero.Pilferer)).toThrow("hire this hero first");
    expect(() => hire(match, "alice", 6)).toThrow("unknown hero");

    useHero(match, "alice", Hero.Sentinel);
    expect(seat(match, 0).heroes[Hero.Sentinel]!.until).toBe(now + 9);
  });

  test("Overtime and Automaton", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 0, 10_000);
    give(match, 1, 10_000);
    build(match, "alice", Building.Prospector);
    build(match, "alice", Building.Prospector);
    hire(match, "alice", Hero.Foreman);
    expect(seat(match, 0).rate).toBe(3_200); // 1 + 2 × 1 × 1.10

    useHero(match, "alice", Hero.Foreman);
    expect(seat(match, 0).rate).toBe(5_400); // the buildings' 2.2 g/s, doubled
    expect(() => useHero(match, "alice", Hero.Foreman)).toThrow("this hero is recharging");
    wait(9);
    expect(seat(match, 0).rate).toBe(3_200);

    hire(match, "alice", Hero.Engineer);
    useHero(match, "alice", Hero.Engineer);
    expect(seat(match, 0).rate).toBe(4_264); // 2 taps of 0.532 gems per second

    hire(match, "bob", Hero.Foreman);
    expect(() => useHero(match, "bob", Hero.Foreman)).toThrow("build something for the Foreman to boost");
  });

  test("Pack and the Rat Tamer", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 0, 10_000);
    hire(match, "alice", Hero.RatTamer);
    expect(seat(match, 0).ratsLoss).toEqual([0, 400]); // 40 % with the Rat Tamer

    attack(match, "alice", 1, AttackKind.Rats); // 38 gems, and the Rats cool down
    useHero(match, "alice", Hero.RatTamer, 1); // free, whatever the cooldown
    expect(seat(match, 0).stock).toBe(9_917_000); // 10000 − 45 for the Rat Tamer − 38
    expect(() => attack(match, "alice", 1, AttackKind.Raid)).toThrow("too many attacks in flight");

    wait(12); // both waves land: 40 % of 1 g/s, then 40 % of the 0.6 g/s left
    expect(seat(match, 0).rate).toBe(1_640);
    expect(seat(match, 1).rate).toBe(360);
  });

  test("Wallwalk and the Pilferer", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    build(match, "bob", Building.Strongbox); // a Dwarf's first Strongbox protects 36 %
    give(match, 0, 10_000);
    give(match, 1, 400);
    hire(match, "alice", Hero.Pilferer);
    expect(seat(match, 0).raidLoot).toEqual([0, 132_800]); // 415 at arrival, 64 % open, 25 % of it, +100 %

    useHero(match, "alice", Hero.Pilferer);
    expect(seat(match, 0).wallwalk).toBe(true);
    expect(seat(match, 0).raidLoot).toEqual([0, 156_000]); // the Strongbox no longer counts: 207.5 gems, capped at 3 × 52
    expect(seat(match, 0).attackCost[AttackKind.Raid]).toBe(0); // and the raid is free
    expect(() => useHero(match, "alice", Hero.Pilferer)).toThrow("this hero is recharging");

    attack(match, "alice", 1, AttackKind.Raid);
    expect(seat(match, 0).wallwalk).toBe(false);
    expect(seat(match, 0).stock).toBe(9_955_000); // 10000 − 45 for the Pilferer, nothing for the raid
    wait(15);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 156_000 }));
  });

  test("Return to Sender", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 0, 1_000);
    give(match, 1, 10_000);
    hire(match, "bob", Hero.Sentinel);
    attack(match, "alice", 1, AttackKind.Raid); // 52 gems, lands in 15 s
    wait(10);
    useHero(match, "bob", Hero.Sentinel); // open for 9 s: the raid lands inside
    wait(10);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "returned", from: 0, to: 1 }));
    // The raid hits alice instead: 25 % of her 963 gems, capped at 3 × 52; the thieves run to bob.
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "raid", from: 1, to: 0, amount: 156_000 }));
    expect(view(match).intrusions![0]).toMatchObject({ from: 1, to: 0 });
    expect(seat(match, 0).stock).toBe(812_000);
    wait(8);
    expect(seat(match, 1).stock).toBe(10_139_000); // 10000 − 45 + 28 s + 156
  });

  test("Hunt and the Ferret Breeder", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 1, 10_000);
    hire(match, "bob", Hero.FerretBreeder);
    expect(seat(match, 1).tapPower).toBe(20_800); // a Dwarf's 1.3, and the Ferret Breeder's +60 %
    expect(() => useHero(match, "bob", Hero.FerretBreeder)).toThrow(
      "there are no rats, thieves, traps or tremors to hunt",
    );

    attack(match, "alice", 1, AttackKind.Rats);
    wait(12);
    expect(seat(match, 1).rate).toBe(750);
    expect(seat(match, 1).heroes[Hero.FerretBreeder]!.value).toBe(6); // a Hunt would chase six rats

    useHero(match, "bob", Hero.FerretBreeder);
    expect(log(match)).toContainEqual(expect.objectContaining({ what: "hunt", from: 1, to: 1, amount: 6 }));
    expect(seat(match, 1).rate).toBe(1_000);
    expect(seat(match, 0).rate).toBe(1_000); // alice no longer feeds on bob
    expect(match.seats[1]!.tally![MatchEngine.Stat.Chased]).toBe(6);
  });

  test("the Sentinel slows the thieves", () => {
    const match = duel(Race.Sprite, Race.Dwarf);
    give(match, 1, 10_000);
    hire(match, "bob", Hero.Sentinel);
    expect(seat(match, 1).thievesRun).toBe(10); // 8 s, 30 % longer
    attack(match, "alice", 1, AttackKind.Raid);
    wait(15);
    expect(view(match).intrusions![0]!.until).toBe(now + 10);
  });
});

describe("paths at milestones", () => {
  test("a path is free, once the milestone is reached, once per fork, and seen by everyone", () => {
    const match = duel(Race.Sprite, Race.Gnome);
    give(match, 0, 2_000);
    // In 3 minutes, the Prospectors' first milestone is at 7.
    for (let i = 0; i < 6; i++) build(match, "alice", Building.Prospector);
    expect(seat(match, 0).forkOpen).toEqual([false, false, false]);
    expect(() => MatchEngine.choosePath(match, "alice", Fork.Prospectors, 1, now)).toThrow("reach the milestone first");
    build(match, "alice", Building.Prospector);
    expect(seat(match, 0).forkOpen).toEqual([true, false, false]);
    expect(seat(match, 0).pathGain[0]![0]).toBe(7_000); // Deep Veins: +7 g/s now
    const stock = seat(match, 0).stock;
    expect(() => MatchEngine.choosePath(match, "alice", 3, 1, now)).toThrow("unknown fork");
    expect(() => MatchEngine.choosePath(match, "alice", Fork.Prospectors, 3, now)).toThrow("unknown path");
    MatchEngine.choosePath(match, "alice", Fork.Prospectors, 1, now);
    expect(seat(match, 0).stock).toBe(stock);
    expect(seat(match, 0).rate).toBe(22_000); // 7 × 2 × 1.5 + the Burrow
    expect(seat(match, 1).paths).toEqual([0, 0, 0]);
    expect(view(match).players![0]!.paths).toEqual([1, 0, 0]); // bob reads it too
    expect(seat(match, 0).forkOpen).toEqual([false, false, false]);
    expect(() => MatchEngine.choosePath(match, "alice", Fork.Prospectors, 2, now)).toThrow(
      "a path was already taken at this milestone",
    );
  });

  test("Final Rush: taps mine twice as much in the last 30 seconds only", () => {
    const match = duel(Race.Goblin, Race.Gnome);
    give(match, 0, 2_000); // Instinct 1 and 2: 300 + 750 gems
    MatchEngine.upgrade(match, "alice", Upgrade.Instinct, now);
    MatchEngine.upgrade(match, "alice", Upgrade.Instinct, now);
    MatchEngine.choosePath(match, "alice", Fork.Instinct, 2, now);
    const gain = seat(match, 0).tapGain;
    expect(view(match).finalRushSeconds).toBe(30);
    wait(180 - 31);
    expect(seat(match, 0).tapGain).toBe(gain);
    wait(1);
    expect(seat(match, 0).tapGain).toBe(gain * 2);
  });
});

describe("story levels", () => {
  const def: LevelDef = {
    n: 1,
    chapter: 1,
    name: "First Swing",
    line: "",
    race: Race.Gnome,
    bot: 0,
    seconds: 120,
    stock: 50 * MG,
    open: OpenPickaxe | (1 << Building.Prospector),
    attacks: 0,
    botAttacks: 1 << AttackKind.Rats,
    trolls: 0,
    goal: Goal.HandMined,
    target: 20 * MG,
    stars: [60 * MG, 80 * MG, 1_000 * MG],
    nuggets: 10,
    title: "",
    ...neutralRules(50 * MG),
  };
  const bot = (race: Race): MatchEngine.Joiner => ({ ...player("bot", race), bot: true });

  test("a level is played alone against a bot, with its own length, stock and rules", () => {
    const match = MatchEngine.newLevelMatch(1, now, player("alice", Race.Sprite), def);
    expect(() => join(match, "bob", Race.Gnome)).toThrow("a story level is played alone, against a bot");
    MatchEngine.join(match, bot(Race.Gnome), -1, now);
    wait(countdown);
    expect(view(match).status).toBe("running");
    expect(view(match).endAt).toBe(now + 120);
    expect([seat(match, 0).stock, seat(match, 1).stock]).toEqual([50 * MG, 50 * MG]);
    expect(seat(match, 0).allowed).toEqual({ open: def.open, attacks: 0, tap: true, chase: true });
    expect(seat(match, 1).allowed).toEqual({ open: def.open, attacks: 1 << AttackKind.Rats, tap: true, chase: true });
    expect(view(match).trolls).toEqual([]);
    // Traps last as long as the engine makes them last in a level (the story's pace), not by the level's length.
    expect(view(match).trapSettings.map((trap) => trap.lasts)).toEqual(
      [0, 1, 2].map((setting) => Rules.trapSetting(setting, Rules.StoryPace).lasts),
    );
    expect(() => build(match, "alice", Building.MineShaft)).toThrow("not open in this level");
    expect(() => MatchEngine.upgrade(match, "alice", Upgrade.Instinct, now)).toThrow("not open in this level");
    expect(() => hire(match, "alice", Hero.Foreman)).toThrow("not open in this level");
    expect(() => attack(match, "alice", 1, AttackKind.Rats)).toThrow("this attack is not open in this level");
    expect(() => attack(match, "bot", 0, AttackKind.Raid)).toThrow("this attack is not open in this level");
    give(match, 0, 1_000);
    give(match, 1, 1_000);
    const rats = seat(match, 1).attackCost[AttackKind.Rats];
    MatchEngine.upgrade(match, "bot", Upgrade.Pickaxe, now);
    expect(seat(match, 1).attackCost[AttackKind.Rats]).toBeGreaterThan(rats); // a level prices attacks on taps too, as a match does
    attack(match, "bot", 0, AttackKind.Rats);
    build(match, "alice", Building.Prospector);
    expect(view(match).campaign).toMatchObject({
      level: 1,
      name: "First Swing",
      goal: Goal.HandMined,
      target: 20 * MG,
      value: 0,
      stars: def.stars,
    });
  });

  test("its result: the goal, then a star for each threshold the hoard reaches", () => {
    const play = (mined: number) => {
      const match = MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), def);
      MatchEngine.join(match, bot(Race.Gnome), -1, now);
      wait(countdown + 20); // 20 s of tapping in hand
      mine(match, "alice", mined * MG);
      expect(view(match).campaign!.value).toBe(mined * MG);
      // A goal counted as it goes is reached as soon as the value gets there.
      expect(view(match).campaign!.reached).toBe(mined * MG >= def.target);
      wait(100 + Rules.MineGrace);
      settle(match);
      return match.level!.result!;
    };
    // 50 gems to start, the mined gems, and 120 s of the Burrow.
    expect(play(30)).toEqual({ cleared: true, stars: 2, hoard: 200 * MG, value: 30 * MG });
    expect(play(10)).toEqual({ cleared: false, stars: 0, hoard: 180 * MG, value: 10 * MG });
    // A goal decided at the end, as a win, is not reached before the end, whatever the hoard.
    const win = MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, goal: Goal.Win, target: 0 });
    MatchEngine.join(win, bot(Race.Gnome), -1, now);
    wait(countdown);
    give(win, 0, 1_000);
    expect(view(win).campaign!.reached).toBe(false);
    wait(120 + Rules.MineGrace);
    settle(win);
    expect(win.level!.result!.cleared).toBe(true);
    expect(view(win).campaign!.reached).toBe(true);
    // Two trolls at a quarter and three quarters of the level.
    const match = MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, trolls: 2 });
    expect(match.trolls!.map((troll) => troll.offset)).toEqual([30, 90]);
  });

  test("its multipliers: taps on the crystal, prices and production for the player, production and stock for the bot; the price shown is paid", () => {
    const start = (rules: Partial<LevelDef>) => {
      const match = MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, ...rules });
      MatchEngine.join(match, bot(Race.Gnome), -1, now);
      return match;
    };
    const plain = start({});
    const odd = start({ tapBP: 20_000, buildBP: 15_000, prodBP: 5_000, botProdBP: 20_000, botStock: 300 * MG });
    wait(countdown);
    expect(seat(odd, 0).tapGain).toBe(2 * seat(plain, 0).tapGain);
    const price = seat(plain, 0).nextCost[Building.Prospector]!;
    expect(seat(odd, 0).nextCost[Building.Prospector]).toBe(Math.floor((price * 15_000) / 10_000));
    expect([seat(plain, 1).stock, seat(odd, 1).stock]).toEqual([50 * MG, 300 * MG]);
    // A Prospector's production: halved for the player, doubled for the bot; the Burrow's stays.
    const added = [plain, odd].map((match) => {
      give(match, 0, 1_000);
      give(match, 1, 1_000);
      const before = [seat(match, 0).rate, seat(match, 1).rate];
      const shown = seat(match, 0).nextCost[Building.Prospector]!;
      build(match, "alice", Building.Prospector);
      build(match, "bot", Building.Prospector);
      expect(seat(match, 0).stock).toBe(1_000 * MG - shown);
      return [seat(match, 0).rate - before[0]!, seat(match, 1).rate - before[1]!];
    });
    expect(seat(odd, 0).rate - added[1]![0]!).toBe(seat(plain, 0).rate - added[0]![0]!);
    expect(Math.abs(added[1]![0]! - added[0]![0]! / 2)).toBeLessThanOrEqual(1);
    expect(Math.abs(added[1]![1]! - added[0]![1]! * 2)).toBeLessThanOrEqual(1);
    expect(view(odd).campaign!.rules).toMatchObject({
      tapBP: 20_000,
      buildBP: 15_000,
      prodBP: 5_000,
      botProdBP: 20_000,
      botStock: 300 * MG,
    });
    expect(() => start({ tapBP: 50_000 })).toThrow("a level's multiplier is 2500 to 40000");
    expect(() => start({ flags: 4 })).toThrow("unknown level flags");
  });

  test("NoTap and NoChase close the crystal and the chase to the player, never to the bot", () => {
    const match = MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, flags: NoTap | NoChase });
    MatchEngine.join(match, bot(Race.Gnome), -1, now);
    wait(countdown + 5);
    expect(seat(match, 0).allowed).toMatchObject({ tap: false, chase: false });
    expect(seat(match, 1).allowed).toMatchObject({ tap: true, chase: true });
    expect(() => mine(match, "alice", MG)).toThrow("tapping the crystal is not open in this level");
    expect(() => MatchEngine.chase(match, "alice", 1, 0, 1, now)).toThrow("chasing by hand is not open in this level");
    expect(mine(match, "bot", MG)).toBe(MG);
  });

  test("a second goal is needed as well, and a level may impose the player's race", () => {
    const both = { ...def, goal2: Goal.Prospectors, target2: 1 };
    const play = (prospector: boolean) => {
      const match = MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), both);
      MatchEngine.join(match, bot(Race.Gnome), -1, now);
      wait(countdown + 20);
      mine(match, "alice", 30 * MG);
      if (prospector) {
        give(match, 0, 1_000);
        build(match, "alice", Building.Prospector);
      }
      expect(view(match).campaign).toMatchObject({
        goal: Goal.HandMined,
        value: 30 * MG,
        goal2: Goal.Prospectors,
        target2: 1,
        value2: prospector ? 1 : 0,
      });
      wait(100 + Rules.MineGrace);
      settle(match);
      return match.level!.result!;
    };
    expect(play(false)).toMatchObject({ cleared: false, stars: 0, value2: 0 });
    expect(play(true)).toMatchObject({ cleared: true, value2: 1 });
    const golems = { ...def, you: Race.Dwarf };
    expect(() => MatchEngine.newLevelMatch(1, now, player("alice", Race.Gnome), golems)).toThrow(
      "this level is played with another race",
    );
    expect(MatchEngine.newLevelMatch(1, now, player("alice", Race.Dwarf), golems).seats[0]!.race).toBe(Race.Dwarf);
  });
});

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
} from "@kingofthemine/core";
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

/** A match without its trolls, so that each test sees only what it tests; the troll tests put them back. */
const create = (who: string, race: Race, format = Format.Duel) => {
  const m = M.newMatch(1, format, Length.Short, now, player(who, race));
  m.trolls = [];
  return m;
};
const join = (m: M.MatchState, who: string, race: Race, team = -1) => M.join(m, player(who, race), team, now);

/** A running 1v1 of 3 minutes between alice (seat 0) and bob (seat 1), at its start. */
function duel(ra: Race, rb: Race): M.MatchState {
  const m = create("alice", ra);
  join(m, "bob", rb);
  wait(10);
  return m;
}

const view = (m: M.MatchState) => M.view(m, now);
const seat = (m: M.MatchState, i: number) => view(m).players![i]!;
const log = (m: M.MatchState) => view(m).log!;
/** Sets the stock of the player in seat i, in gems. */
const give = (m: M.MatchState, i: number, gems: number) => {
  m.seats[i]!.stock = gems * MG;
};

const build = (m: M.MatchState, who: string, b: Building) => M.build(m, who, b, now);
const mine = (m: M.MatchState, who: string, gems: number) => M.mine(m, who, gems, now);
const attack = (m: M.MatchState, who: string, target: number, kind: number) => M.attack(m, who, target, kind, now);
const hire = (m: M.MatchState, who: string, x: number) => M.hireHero(m, who, x, now);
const levelUp = (m: M.MatchState, who: string, x: number) => M.levelUpHero(m, who, x, now);
const useHero = (m: M.MatchState, who: string, x: number, target = -1) => M.useHero(m, who, x, target, now);
const surrender = (m: M.MatchState, who: string) => M.surrender(m, who, now);
const settle = (m: M.MatchState) => M.settle(m, now);

beforeEach(() => {
  now = 1_000_000;
  nextId = 0;
});

describe("lobby and lifecycle", () => {
  test("a full match", () => {
    const m = create("alice", Race.Gnome);
    expect(view(m).status).toBe("lobby");
    expect(view(m).players![0]!.race).toBe(-1); // secret while the lobby is open

    join(m, "bob", Race.Goblin);
    expect(view(m).status).toBe("starting");
    expect(view(m).players!.map((p) => p.race)).toEqual([Race.Gnome, Race.Goblin]);

    wait(10);
    expect(view(m).status).toBe("running");

    wait(60);
    expect(seat(m, 0).stock).toBe(160_000); // 100 + 60 s × 1 g/s
    expect(seat(m, 1).stock).toBe(160_000);

    build(m, "alice", Building.Prospector); // 24 gems: 60 at 40 % in 3 minutes
    expect(seat(m, 0).stock).toBe(136_000);
    wait(10);
    expect(seat(m, 0).stock).toBe(156_300); // 10 s × (1 + 1 × 1.03) g/s

    expect(mine(m, "alice", 30_000)).toBe(30_000); // 30 gems mined by hand, in one save
    expect(seat(m, 0).stock).toBe(186_300);
    expect(() => settle(m)).toThrow("the match has not ended");

    wait(110); // 180 s in all
    expect(view(m).status).toBe("ended");
    expect(() => build(m, "alice", Building.Prospector)).toThrow("the match is not running");
    expect(() => settle(m)).toThrow("the last mined gems may still arrive");
    wait(10);
    expect(() => mine(m, "alice", 1_000)).toThrow("the match is not running");

    settle(m);
    const v = view(m);
    expect(v.status).toBe("settled");
    expect(v.winner).toBe(0);
    expect(v.summary!.map((p) => p.score)).toEqual([409_600, 280_000]); // 186.3 + 110 s × 2.03; 100 + 180 s × 1
    expect(v.players).toBeUndefined();

    settle(m); // a second call does nothing
    expect(view(m).winner).toBe(0);
  });

  test("an identical play is a draw", () => {
    const m = duel(Race.Gnome, Race.Gnome);
    wait(310);
    settle(m);
    expect(view(m).winner).toBe(-1);
  });

  test("a lobby expires, and an empty lobby is cancelled", () => {
    const m = create("alice", Race.Gnome);
    wait(300);
    expect(view(m).status).toBe("cancelled");
    expect(() => join(m, "bob", Race.Gnome)).toThrow("this match is not open");

    const other = create("alice", Race.Gnome);
    M.leave(other, "alice", now);
    expect(view(other).status).toBe("cancelled");
  });

  test("the race can change while the lobby is open", () => {
    const m = create("alice", Race.Gnome);
    M.changeRace(m, "alice", Race.Goblin, now);
    M.changeRace(m, "alice", Race.Dwarf, now); // as often as she likes
    expect(() => M.changeRace(m, "stranger", Race.Gnome, now)).toThrow("you do not play in this match");
    expect(() => M.changeRace(m, "alice", 7, now)).toThrow("unknown race");

    join(m, "bob", Race.Sprite); // the lobby is full: races lock
    expect(() => M.changeRace(m, "alice", Race.Gnome, now)).toThrow("races are locked once the lobby is full");
    expect(seat(m, 0).race).toBe(Race.Dwarf);
  });

  test("action guards", () => {
    const m = create("alice", Race.Gnome);
    expect(() => join(m, "alice", Race.Gnome)).toThrow("already in this match");
    join(m, "bob", Race.Gnome);
    expect(() => build(m, "alice", Building.Prospector)).toThrow("the match is not running");
    wait(10);
    expect(() => build(m, "stranger", Building.Prospector)).toThrow("you do not play in this match");
    expect(() => build(m, "alice", Building.CrystalForge)).toThrow("not enough gems");
    expect(() => build(m, "alice", Building.Burrow)).toThrow("unknown building");
  });

  test("invalid arguments", () => {
    expect(() => M.newMatch(1, 9 as Format, Length.Short, now, player("alice", Race.Gnome))).toThrow("unknown format");
    expect(() => M.newMatch(1, Format.Duel, 9 as Length, now, player("alice", Race.Gnome))).toThrow("unknown length");
    expect(() => M.newMatch(1, Format.Duel, Length.Short, now, player("alice", 9 as Race))).toThrow("unknown race");
    const m = create("alice", Race.Gnome, Format.Teams);
    expect(() => join(m, "bob", Race.Gnome, 2)).toThrow("team is 0, 1 or -1");
  });

  test("values the app and the bots read", () => {
    const m = duel(Race.Gnome, Race.Goblin);
    const v = view(m);
    expect([v.ratsDuration, v.raidShieldDuration, v.caveInDuration, v.sendFeeBP, v.chaseShareBP]).toEqual([
      27, 18, 24, 2_000, 10_000,
    ]);
    expect([v.maxClicksPerSecond, v.mineWindow, v.mineGrace]).toEqual([6, 60, 10]);
    expect(v.endAt - v.startAt).toBe(180);
    expect(seat(m, 0).buildingGain).toEqual([0, 1030, 5150, 30900, 0, 0, 0]); // no Deep Drill in 3 minutes // Gnome: buildings +3 %
    expect(seat(m, 1).buildingGain).toEqual([0, 1000, 5000, 30000, 0, 0, 0]);
    expect(seat(m, 0).attackTravel).toEqual([12, 15, 18]);
    expect(seat(m, 1).attackTravel).toEqual([8, 10, 12]); // Goblins travel 30 % faster
    expect(seat(m, 0).protection).toBe(0);
    build(m, "alice", Building.Strongbox);
    expect(seat(m, 0).protection).toBe(3_000);
  });

  test("a read never changes the match", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    attack(m, "alice", 1, AttackKind.Raid);
    wait(15);
    const before = structuredClone(m);
    expect(seat(m, 1).stock).toBe(86_250); // the raid shows before anyone acts
    expect(m).toEqual(before);
  });
});

describe("the values of the rules in the view", () => {
  test("the view carries every limit and share the app shows, so the app copies no rule", () => {
    const v = view(duel(Race.Gnome, Race.Goblin));
    expect(v).toMatchObject({
      minSend: R.MinSend,
      interceptShareBP: R.InterceptShareBP,
      trollLootBP: R.TrollLootBP,
      craftMineBP: R.CraftMineBP,
      caveInRefundBP: R.CaveInRefundBP,
      maxInFlight: R.MaxInFlight,
    });
    expect(v.intruders[AttackKind.Rats]).toBe(R.intruderSpec(AttackKind.Rats).count);
    expect(v.intruders[AttackKind.Raid]).toBe(R.intruderSpec(AttackKind.Raid).count);
    expect(v.intruders[AttackKind.Convoy]).toBe(0); // a convoy brings no intruder
    expect(v.intruders[AttackKind.Intercept]).toBe(0);
  });
});

describe("mining and upgrades", () => {
  test("the clicking bank", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect(() => mine(m, "alice", 0)).toThrow("mine at least one milli-gem");
    expect(mine(m, "alice", 3_000)).toBe(0); // no clicking time in hand at the start

    wait(10); // 10 s of clicking in hand
    expect(mine(m, "alice", 3_192)).toBe(3_192); // 6 clicks of 0.532 gems (Sprite)
    expect(mine(m, "bob", 10_000)).toBe(10_000); // 20 clicks of half a gem
    expect(seat(m, 0).stock).toBe(113_192);
    expect(seat(m, 1).stock).toBe(120_000);
    expect(seat(m, 0).clickGain).toBe(532);
    expect([seat(m, 0).minedAt, seat(m, 0).mineBank]).toEqual([now, 9_000]); // 1 s of 10 used
    expect(mine(m, "alice", 1_000_000)).toBe(28_728); // the 9 s left: 54 clicks of 0.532 gems
    expect(mine(m, "alice", 1_000)).toBe(0);

    M.upgrade(m, "alice", Upgrade.Pickaxe, now); // 20 gems: 50 at 40 % in 3 minutes
    let me = seat(m, 0);
    expect(me.stock).toBe(121_920);
    expect(me.upgrades).toEqual([1, 0]);
    expect(me.upgradeCost).toEqual([32_000, 120_000]); // 80 and 300 at 40 %
    expect(me.clickGain).toBe(1_065);
    expect(me.clickGainAfter).toEqual([1_597, 1_065]); // the Instinct shares the buildings' mining: none yet, the Burrow does not count

    wait(5);
    expect(mine(m, "alice", 100_000)).toBe(31_950); // no more than clicking could mine: 5 s × 6 × 1.065 gems
    expect(seat(m, 0).stock).toBe(158_870);

    wait(5);
    expect(mine(m, "alice", 1_000)).toBe(1_000);
    expect(() => M.upgrade(m, "alice", 2, now)).toThrow("unknown upgrade");

    wait(100); // the bank holds a minute at most
    // 60 s × 6 clicks × 1.065 gems, less one milli-gem: the bank kept a few seconds from before, worth a little less once rounded.
    expect(mine(m, "alice", 1_000_000)).toBe(383_399);
    me = seat(m, 0);
    expect(me.mineBank).toBe(0);
  });

  // A cheat to refuse: keep a minute of taps, buy a Pickaxe, then claim the
  // minute at the new price of a tap.
  test("taps kept for later are paid at what a tap was worth when they came", () => {
    const m = duel(Race.Gnome, Race.Gnome);
    wait(60); // a minute of taps in hand, at half a gem each
    M.upgrade(m, "alice", Upgrade.Pickaxe, now); // from now on, a tap is worth a gem
    expect(seat(m, 0).clickGain).toBe(1_000);
    expect(mine(m, "alice", 1_000_000)).toBe(180_000); // 60 s × 6 clicks × half a gem, not × 1
    wait(10);
    expect(mine(m, "alice", 1_000_000)).toBe(60_000); // the taps after the Pickaxe: 10 s × 6 × 1 gem
  });

  test("a bank half spent keeps the worth of what is left", () => {
    const m = duel(Race.Gnome, Race.Gnome);
    wait(10); // 30 taps worth 30 gems
    expect(mine(m, "alice", 15_000)).toBe(15_000);
    expect(seat(m, 0).mineBank).toBe(5_000);
    M.upgrade(m, "alice", Upgrade.Pickaxe, now);
    expect(mine(m, "alice", 1_000_000)).toBe(15_000); // the 5 s left, still at 1 gem a tap
  });

  test("the last save may come after the end", () => {
    const m = duel(Race.Gnome, Race.Gnome);
    wait(150);
    expect(mine(m, "alice", 30_000)).toBe(30_000);
    wait(30);
    expect(view(m).status).toBe("ended");
    wait(5);
    // 50 s were left after the first save, and the bank filled for 30 s until the end, not after: a minute at most.
    expect(mine(m, "alice", 1_000_000)).toBe(180_000);
    expect(mine(m, "alice", 1_000)).toBe(0);
    wait(5);
    settle(m);
    expect(view(m).summary![0]!.score).toBe(490_000); // 100 + 180 s × 1 + 30 + 180
  });
});

describe("attacks and intruders", () => {
  test("rats land as six rats, each eating a share until chased or gone", () => {
    const m = duel(Race.Sprite, Race.Gnome); // both produce 1 g/s; bob's click yields half a gem
    expect(seat(m, 0).ratsLoss).toEqual([0, 250]);
    attack(m, "alice", 1, AttackKind.Rats); // 30 + 8 s × 1 g/s = 38 gems
    expect(seat(m, 0).stock).toBe(62_000);
    expect(view(m).incoming![0]).toMatchObject({ id: 1, kind: 0, from: 0, to: 1, arriveAt: now + 12 });
    expect(() => attack(m, "alice", 1, AttackKind.Rats)).toThrow("this attack is cooling down");

    wait(12); // the rats land; the read applies them
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_250, 750]);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "rats", from: 0, to: 1, amount: 250 }));
    expect(view(m).incoming).toEqual([]);
    // 38 gems of attack against a half-gem click: 12 taps a rat.
    expect(view(m).intrusions![0]).toMatchObject({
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
    expect(seat(m, 0).stock).toBe(107_750); // 62 + 12 s × 1 + 27 s × 1.25
    expect(seat(m, 1).stock).toBe(132_250); // 100 + 12 s × 1 + 27 s × 0.75
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 6_750, potential: 6_750 });
  });

  test("the view ranks a mine's intrusions in the order they are chased: thieves before rats", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    attack(m, "alice", 1, AttackKind.Rats);
    attack(m, "alice", 1, AttackKind.Raid);
    wait(15); // the rats landed 3 s ago, the thieves now
    const [rats, thieves] = view(m).intrusions!;
    expect(rats).toMatchObject({ kind: AttackKind.Rats, urgency: 1 });
    expect(thieves).toMatchObject({ kind: AttackKind.Raid, urgency: 0 });
  });

  test("taps from the mining bank chase a rat out; it stops eating at once", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    wait(4); // bob keeps 4 s of taps in hand before the rats leave
    attack(m, "alice", 1, AttackKind.Rats);
    wait(12); // they land; bob has 16 s of clicking in his bank: 96 taps
    expect(() => M.chase(m, "bob", 1, -1, 1, now)).toThrow("unknown intruder");
    expect(() => M.chase(m, "bob", 1, 0, 0, now)).toThrow("tap at least once");
    expect(M.chase(m, "bob", 1, 0, 4, now)).toBe(4); // 4 of the 12 taps the first rat takes
    expect(view(m).intrusions![0]!.health[0]).toBe(80_000);
    expect(M.chase(m, "bob", 1, 0, 20, now)).toBe(8); // only what it still needs
    expect(view(m).intrusions![0]!.chasedAt[0]).toBe(now);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_208, 792]); // its 0.042 g/s come back
    expect(M.chase(m, "bob", 1, 0, 1, now)).toBe(0); // gone already: a late tap counts for nothing
    expect(M.chase(m, "alice", 1, 1, 1, now)).toBe(0); // not in her mine
    expect(seat(m, 1).mineBank).toBe(13_999); // 12 taps: 2 s of clicking

    for (let i = 1; i < 6; i++) M.chase(m, "bob", 1, i, 12, now);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_000, 1_000]);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 0, potential: 6_750 });
    expect(m.seats[1]!.tally![M.Stat.Chased]).toBe(6);
    // The bank holds 6 taps a second: a player who just mined it all has few taps to chase with.
    expect(seat(m, 1).mineBank).toBe(3_999);
  });

  test("a raid: thieves carry the loot to the bridge, and each one caught drops its sack", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    expect(seat(m, 0).raidLoot).toEqual([0, 28_750]); // 25 % of bob's 115 gems at arrival
    attack(m, "alice", 1, AttackKind.Raid); // 40 + 12 s × 1 g/s = 52 gems
    expect(seat(m, 0).stock).toBe(48_000);
    wait(15);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 28_750 }));
    expect(seat(m, 1).stock).toBe(86_250); // the thieves took 28.75 gems at once
    expect(seat(m, 0).stock).toBe(63_000); // the loot is on its way
    const x = view(m).intrusions![0]!;
    expect(x).toMatchObject({
      kind: AttackKind.Raid,
      until: now + 8,
      maxHealth: 120_000,
      share: [5_750, 5_750, 5_750, 5_750, 5_750],
    });
    expect(m.events.length).toBe(1); // reads never write
    expect(m.seats[1]!.stock).toBe(100_000);

    // Another raid now would land inside the 18 s shield.
    m.seats[0]!.stock += 1_000_000 * MG;
    m.seats[0]!.cooldowns[1] = 0;
    attack(m, "alice", 1, AttackKind.Raid);

    M.chase(m, "bob", x.id, 0, 12, now);
    M.chase(m, "bob", x.id, 1, 12, now); // two thieves caught
    expect(seat(m, 1).stock).toBe(97_750);
    wait(8); // the three others cross the bridge
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_escaped", from: 0, to: 1, amount: 17_250 }));
    expect(seat(m, 0).stock).toBe(1_000_000_000 + 63_000 - 52_000 + 8_000 + 17_250);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 17_250, potential: 28_750 });
    M.resolveUntil(m, now);
    expect(m.seats[0]!.tally![M.Stat.Stolen]).toBe(17_250);
    expect(m.seats[1]!.tally![M.Stat.Lost]).toBe(17_250);
    expect(m.seats[1]!.tally![M.Stat.Chased]).toBe(2);

    wait(7);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_blocked", from: 0, to: 1 }));
  });

  test("thieves still in the mine at the end drop their sacks", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    wait(160);
    attack(m, "alice", 1, AttackKind.Raid);
    wait(15); // it lands 5 s before the end; thieves need 8
    const loot = view(m).intrusions![0]!.share.reduce((a, b) => a + b, 0);
    const before = seat(m, 1).stock;
    wait(5);
    expect(view(m).status).toBe("ended");
    expect(seat(m, 1).stock).toBe(before + 5_000 + loot);
    expect(log(m).some((l) => l.what === "raid_escaped")).toBe(false);
  });

  test("a strongbox protects the stock", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect([seat(m, 1).protection, seat(m, 1).protectionNext]).toEqual([0, 3_600]);
    build(m, "bob", Building.Strongbox); // 40 gems (100 at 40 % in 3 minutes): 60 left
    attack(m, "alice", 1, AttackKind.Raid);
    wait(15);
    expect(seat(m, 1).stock).toBe(63_000); // 75 gems, 36 % protected: 25 % of 48 is 12
  });

  test("rats count the gems they divert while they run; a Hunt cuts them short", () => {
    const m = duel(Race.Sprite, Race.Dwarf); // both produce 1 g/s
    attack(m, "alice", 1, AttackKind.Rats);
    wait(12 + 27); // they land, then run 27 s at 0.25 g/s
    M.resolveUntil(m, now);
    expect(m.seats[0]!.tally![M.Stat.Stolen]).toBe(6_750);
    expect(m.seats[1]!.tally![M.Stat.Lost]).toBeGreaterThan(0);
    mine(m, "bob", 5_000);
    expect(m.seats[1]!.tally![M.Stat.HandMined]).toBeGreaterThan(0);

    const h = duel(Race.Sprite, Race.Dwarf);
    give(h, 1, 10_000);
    hire(h, "bob", Hero.FerretBreeder);
    attack(h, "alice", 1, AttackKind.Rats);
    wait(12 + 10);
    useHero(h, "bob", Hero.FerretBreeder); // after 10 s of rats
    wait(40);
    M.resolveUntil(h, now);
    expect(h.seats[0]!.tally![M.Stat.Stolen]).toBe(2_500);
  });

  test("attack guards", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect(() => attack(m, "alice", 0, AttackKind.Rats)).toThrow("attack an opponent");
    expect(() => attack(m, "alice", 5, AttackKind.Rats)).toThrow("unknown target");
    expect(() => attack(m, "alice", 1, 9)).toThrow("unknown attack kind");
    give(m, 0, 30);
    expect(() => attack(m, "alice", 1, AttackKind.Rats)).toThrow("not enough gems"); // 38
    wait(170); // 10 s before the end, and a raid travels 15 s
    expect(() => attack(m, "alice", 1, AttackKind.Raid)).toThrow("the attack would arrive after the end");
  });
});

describe("cave-ins and their rocks", () => {
  test("a cave-in stops a copy of the most productive building until its last rock is chased", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 5_000);
    build(m, "bob", Building.Prospector);
    build(m, "bob", Building.MineShaft); // bob: 1 + 1 + 5 = 7 g/s
    give(m, 0, 1_000);
    expect(seat(m, 0).caveInLoss).toEqual([0, 5_000]); // a Mine Shaft
    attack(m, "alice", 1, AttackKind.CaveIn); // 40 + 8 s × 1 g/s
    expect(seat(m, 0).stock).toBe(952_000);
    expect(view(m).incoming![0]).toMatchObject({ kind: AttackKind.CaveIn, from: 0, to: 1, arriveAt: now + 18 });
    expect(() => attack(m, "alice", 1, AttackKind.CaveIn)).toThrow("this attack is cooling down");
    wait(18);
    expect(seat(m, 1).rate).toBe(2_000); // the Mine Shaft stops, for 24 s at most
    expect(log(m).at(-1)).toMatchObject({ what: "cave_in", from: 0, to: 1, amount: 5_000 });
    expect(seat(m, 0).caveInLoss[1]).toBe(1_000); // the next would take the Prospector
    expect(seat(m, 1).effects).toEqual([
      { start: now, end: now + 24, delta: -5_000, source: 1, building: Building.MineShaft },
    ]);
    // 48 gems against a half-gem click, over 4 rocks: 24 taps each, the most; a Dwarf's tap counts 1.3, so 19 of his.
    const x = view(m).intrusions![0]!;
    expect(x).toMatchObject({ kind: AttackKind.CaveIn, building: Building.MineShaft, loss: 5_000, maxHealth: 240_000 });
    for (const i of [0, 1, 2]) expect(M.chase(m, "bob", x.id, i, 19, now)).toBe(19);
    expect(seat(m, 1).rate).toBe(2_000); // it runs again only when the last rock goes
    M.chase(m, "bob", x.id, 3, 19, now);
    expect(seat(m, 1).rate).toBe(7_000);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 0, potential: 120_000 });
  });

  test("a cave-in can drop a mine below a milestone", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    m.seats[1]!.buildings[Building.Prospector] = 10; // ×2: 10 × 1 × 2 = 20 g/s
    give(m, 0, 1_000);
    expect(seat(m, 0).caveInLoss[1]).toBe(11_000); // 9 left, under the milestone: 9 g/s
  });

  test("a cave-in finds no building, and gives half its cost back", () => {
    const m = duel(Race.Gnome, Race.Goblin);
    give(m, 0, 1_000);
    attack(m, "alice", 1, AttackKind.CaveIn); // (40 + 8) × 1.25 for a Gnome
    expect(seat(m, 0).stock).toBe(940_000);
    wait(24);
    expect(log(m).at(-1)).toMatchObject({ what: "cave_in_empty", from: 0, to: 1, amount: 30_000 });
    expect(seat(m, 0).stock).toBe(994_000); // 940 + 24 s × 1 g/s + 30
    expect(view(m).intrusions).toEqual([]);
  });

  test("a Hunt chases the rats and thieves, not the rocks", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 2_000);
    give(m, 1, 5_000);
    build(m, "bob", Building.MineShaft);
    hire(m, "bob", Hero.FerretBreeder);
    attack(m, "alice", 1, AttackKind.CaveIn);
    attack(m, "alice", 1, AttackKind.Rats);
    wait(24);
    expect(seat(m, 1).heroes[Hero.FerretBreeder]!.value).toBe(6); // six rats
    useHero(m, "bob", Hero.FerretBreeder);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "hunt", from: 1, to: 1, amount: 6 }));
    expect(seat(m, 1).effects.map((e) => e.building)).toEqual([Building.MineShaft]);
  });
});

describe("traps and Guard posts", () => {
  test("a trap cuts the target's mining while it stays; chasing it ends the cut", () => {
    const m = duel(Race.Sprite, Race.Gnome); // both produce 1 g/s
    expect(() => M.attack(m, "alice", 1, AttackKind.Trap, now, 3)).toThrow("unknown trap setting");
    M.attack(m, "alice", 1, AttackKind.Trap, now, 0); // a Jaw trap: 20 + 5 s × 1 g/s
    expect(seat(m, 0).stock).toBe(75_000);
    expect(view(m).incoming![0]).toMatchObject({ kind: AttackKind.Trap, setting: 0, arriveAt: now + 12 });
    // What alice's next trap would take bob to clear, by setting; nothing for her own seat.
    expect(view(m).players![0]!.trapTaps).toEqual([[], [12, 24, 36]]);
    // What it would cut from bob's production, by setting, from his rate now; the app shows it as is.
    expect(view(m).players![0]!.trapLoss).toEqual([
      [],
      [0, 1, 2].map((setting) => R.applyBP(1_000, R.trapSetting(setting, Length.Short).cutBP)),
    ]);
    expect(view(m).players![0]!.trapLoss[1]![0]).toBe(600);
    wait(12);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_000, 400]); // −60 %, and nothing for alice
    expect(log(m).at(-1)).toMatchObject({ what: "trap", from: 0, to: 1, amount: 600 });
    // 25 gems against a half-gem click: 50 taps, capped at 24, halved for a Jaw trap; it stays 20 s × 0.75.
    expect(view(m).intrusions![0]).toMatchObject({
      kind: AttackKind.Trap,
      setting: 0,
      until: now + 15,
      maxHealth: 120_000,
      share: [600],
    });
    wait(4);
    expect(M.chase(m, "bob", 1, 0, 18, now)).toBe(12);
    expect(seat(m, 1).rate).toBe(1_000);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 2_400, potential: 9_000 });
  });

  test("a Guard post taps the most urgent intruder once a second; 3 at most, priced on production", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    give(m, 1, 10_000);
    expect(seat(m, 1).nextCost[Building.GuardPost]).toBe(65_000); // 50 + 15 s × 1 g/s
    build(m, "bob", Building.GuardPost);
    expect(seat(m, 1).buildings[Building.GuardPost]).toBe(1);
    attack(m, "alice", 1, AttackKind.Trap); // a Jaw trap: 12 taps
    wait(12);
    expect(view(m).intrusions![0]!.health).toEqual([120_000]);
    wait(3);
    expect(view(m).intrusions![0]!.health).toEqual([60_000]); // one tap a second, worth two
    wait(3);
    expect(view(m).intrusions![0]).toMatchObject({ health: [0], overAt: now });
    expect(seat(m, 1).rate).toBe(1_000);
    build(m, "bob", Building.GuardPost);
    build(m, "bob", Building.GuardPost);
    expect(seat(m, 1).nextCost[Building.GuardPost]).toBe(0);
    expect(() => build(m, "bob", Building.GuardPost)).toThrow("3 Guard posts at most");
  });
});

describe("the tunnel troll", () => {
  const withTrolls = () => {
    const m = M.newMatch(1, Format.Duel, Length.Short, now, player("alice", Race.Gnome));
    join(m, "bob", Race.Gnome);
    wait(10);
    return m;
  };

  test("it comes out at a quarter of the match; its chest goes to those who hit it", () => {
    const m = withTrolls();
    const start = now;
    expect(view(m).trolls).toEqual([
      { at: start + 45, until: start + 75, hp: -1, maxHp: 0, chest: 0, damage: [], over: false },
      { at: start + 135, until: start + 165, hp: -1, maxHp: 0, chest: 0, damage: [], over: false },
    ]);
    expect(() => M.hitTroll(m, "alice", 3, now)).toThrow("there is no troll to hit");
    wait(45);
    // 2 players: 180 hits; its chest: 100 gems and 30 s of their 2 g/s.
    expect(view(m).trolls![0]).toMatchObject({ hp: 180, maxHp: 180, chest: 160_000, damage: [0, 0] });
    expect(log(m).at(-1)).toMatchObject({ what: "troll_up", amount: 160_000 });
    wait(15); // a minute of taps in hand, the most a bank holds
    expect(M.hitTroll(m, "alice", 120, now)).toBe(120);
    expect(M.hitTroll(m, "bob", 180, now)).toBe(60); // only 60 were left
    expect(log(m).at(-1)).toMatchObject({ what: "troll_down", from: 1, amount: 160_000 });
    // alice: 160 gems at 60 s, plus 2/3 of the chest; bob: 1/3.
    expect(seat(m, 0).stock).toBe(160_000 + 106_666);
    expect(seat(m, 1).stock).toBe(160_000 + 53_333);
    expect(seat(m, 1).mineBank).toBe(50_000); // 60 hits took 10 s of taps, which do not mine
  });

  test("a troll that stays takes from the player who hit it least", () => {
    const m = withTrolls();
    wait(45);
    wait(5);
    M.hitTroll(m, "alice", 3, now);
    wait(25); // the troll leaves at 75 s
    expect(log(m).at(-1)).toMatchObject({ what: "troll_pillage", to: 1, amount: 26_250 }); // 15 % of bob's 175 gems
    expect(seat(m, 1).stock).toBe(148_750);
  });
});

describe("team play", () => {
  test("an express send gives a teammate 80 %", () => {
    const m = create("a1", Race.Goblin, Format.Teams);
    join(m, "a2", Race.Gnome, 0);
    join(m, "b1", Race.Dwarf, 1);
    join(m, "b2", Race.Dwarf, 1);
    wait(10);
    expect(M.send(m, "a1", 1, 50_000, now)).toBe(40_000);
    expect(seat(m, 0).stock).toBe(50_000);
    expect(seat(m, 1).stock).toBe(140_000);
    expect(log(m).at(-1)).toMatchObject({ what: "send", from: 0, to: 1, amount: 40_000 });
    expect(seat(m, 0).sendReadyAt).toBe(now + 18);
    expect(() => M.send(m, "a1", 1, 10_000, now)).toThrow("sending is cooling down");
    expect(() => M.send(m, "a2", 2, 10_000, now)).toThrow("send only to a teammate");
    expect(() => M.send(m, "a2", 1, 10_000, now)).toThrow("send only to a teammate");
    expect(() => M.send(m, "a2", 0, 500, now)).toThrow("send 1 gem at least");
    expect(() => M.send(m, "a2", 0, 900_000, now)).toThrow("not enough gems");
  });

  test("a convoy is cheaper, but slow, and the other team can intercept it", () => {
    const m = create("a1", Race.Gnome, Format.Teams);
    join(m, "a2", Race.Gnome, 0);
    join(m, "b1", Race.Sprite, 1);
    join(m, "b2", Race.Dwarf, 1);
    wait(10);
    give(m, 0, 1_000);
    give(m, 2, 1_000);
    expect(M.send(m, "a1", 1, 500_000, now, true)).toBe(460_000); // 8 % lost
    const convoy = M.view(m, now).incoming![0]!;
    expect(convoy).toMatchObject({
      kind: AttackKind.Convoy,
      from: 0,
      to: 1,
      gems: 460_000,
      interceptGems: 230_000, // what an interception would steal
      arriveAt: now + 15,
    }); // everyone sees it
    expect(() => M.intercept(m, "a2", convoy.id, now)).toThrow("intercept the other team's convoys");
    M.intercept(m, "b1", convoy.id, now); // as much as a raid: 40 + 12 s × 1 g/s
    expect(seat(m, 2).stock).toBe(948_000);
    expect(M.view(m, now).incoming![0]).toMatchObject({
      kind: AttackKind.Intercept,
      from: 2,
      to: 1,
      convoy: convoy.id,
      arriveAt: now + 7,
    }); // it lands first
    wait(7);
    expect(log(m).at(-1)).toMatchObject({ what: "intercept", from: 2, to: 1, amount: 230_000 }); // half of it
    wait(8);
    expect(log(m).at(-1)).toMatchObject({ what: "convoy", from: 0, to: 1, amount: 230_000 });

    // Launched too late, an interception cannot catch the convoy.
    wait(14);
    M.send(m, "a1", 1, 100_000, now, true);
    const next = M.view(m, now).incoming![0]!.id;
    wait(8);
    expect(() => M.intercept(m, "b2", next, now)).toThrow("too late to catch this convoy");
  });

  test("a fake convoy looks like a real one, carries nothing, and costs its interceptor", () => {
    const m = create("a1", Race.Gnome, Format.Teams);
    join(m, "a2", Race.Gnome, 0);
    join(m, "b1", Race.Sprite, 1);
    join(m, "b2", Race.Dwarf, 1);
    wait(10);
    give(m, 0, 1_000);
    give(m, 2, 1_000);
    expect(seat(m, 0).decoyCost).toBe(38_000); // 30 + 8 s × 1 g/s
    expect(M.decoy(m, "a1", 1, 500_000, now)).toBe(460_000); // what a convoy of 500 gems would show
    expect(seat(m, 0).stock).toBe(962_000); // only its price leaves
    const fake = M.view(m, now).incoming![0]!;
    expect(fake).toMatchObject({ kind: AttackKind.Convoy, from: 0, to: 1, gems: 460_000, arriveAt: now + 15 });
    expect(Object.keys(fake)).not.toContain("decoy"); // nothing in the view tells it apart
    expect(() => M.decoy(m, "a1", 1, 100_000, now)).toThrow("fake convoys are cooling down");
    M.send(m, "a1", 1, 100_000, now, true); // a real convoy can leave with it
    expect(() => M.decoy(m, "a2", 0, 5_000_000, now)).toThrow("a fake convoy cannot show more than you hold");
    M.intercept(m, "b1", fake.id, now); // as much as a raid: 52 gems
    expect(seat(m, 2).stock).toBe(948_000);
    wait(7);
    expect(log(m).at(-1)).toMatchObject({ what: "intercept_decoy", from: 2, to: 1, amount: 0 });
    const before = seat(m, 1).stock;
    wait(8);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "decoy", from: 0, to: 1, amount: 460_000 }));
    expect(seat(m, 1).stock).toBe(before + 8_000 + 92_000); // 8 s of the Burrow, and the real convoy alone
    expect(() => M.decoy(m, "a1", 2, 10_000, now)).toThrow("send only to a teammate");
  });

  test("in a duel there is nobody to send to", () => {
    const m = duel(Race.Gnome, Race.Gnome);
    expect(() => M.send(m, "alice", 1, 10_000, now)).toThrow("send only to a teammate");
  });
});

describe("surrender", () => {
  test("in a duel, attacks still travelling never land", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    wait(40);
    attack(m, "alice", 1, AttackKind.Raid); // 140 − 52 = 88; lands at +55
    wait(10);
    surrender(m, "bob"); // bob leads with 150 gems, but gives up
    expect(view(m).status).toBe("ended");
    expect(view(m).surrenderTeam).toBe(1);
    expect(() => build(m, "alice", Building.Prospector)).toThrow("the match is not running");
    wait(30);
    settle(m);
    const v = view(m);
    expect(v.winner).toBe(0);
    expect(v.summary!.map((p) => p.score)).toEqual([98_000, 150_000]); // alice: 88 + 10 s × 1 g/s
  });

  test("before the start", () => {
    const m = create("alice", Race.Gnome);
    expect(() => surrender(m, "alice")).toThrow("nothing to surrender"); // in the lobby, leave instead
    join(m, "bob", Race.Goblin);
    surrender(m, "alice"); // dodging after seeing the opponent costs a loss
    wait(10);
    settle(m);
    expect(view(m).winner).toBe(1);
  });

  test("in 2v2, the whole team must give up", () => {
    const m = create("a1", Race.Gnome, Format.Teams);
    join(m, "a2", Race.Gnome, 0);
    expect(() => join(m, "b1", Race.Gnome, 0)).toThrow("this team is full");
    join(m, "b1", Race.Gnome, 1);
    join(m, "b2", Race.Gnome, 1);
    expect(view(m).status).toBe("starting");
    wait(10);
    attack(m, "a1", 3, AttackKind.Rats); // the attacker picks one of the two opponents
    expect(() => attack(m, "a1", 1, AttackKind.Raid)).toThrow("attack an opponent"); // a2 is a teammate
    surrender(m, "b1");
    expect(view(m).status).toBe("running");
    expect(() => surrender(m, "b1")).toThrow("already surrendered");
    surrender(m, "b2");
    expect(view(m).surrenderTeam).toBe(1);
    wait(10);
    settle(m);
    expect(view(m).winner).toBe(0);
  });

  test("in 2v2, a team's bots do not vote: they give up with its players", () => {
    const bot = (address: string): M.Joiner => ({ ...player(address, Race.Goblin), bot: true });
    const m = create("alice", Race.Gnome, Format.Teams);
    M.join(m, bot("flint"), 0, now);
    M.join(m, bot("grit"), 1, now);
    M.join(m, bot("moss"), 1, now);
    wait(10);
    surrender(m, "alice");
    expect(view(m).status).toBe("ended");
    expect(view(m).surrenderTeam).toBe(0);
    expect(m.seats[0]!.surrenderedAt).toBe(now);
    expect(m.seats[1]!.surrendered).toBe(false); // flint followed without a vote of its own
    expect(view(m).players!.map((p) => !!p.bot)).toEqual([false, true, true, true]); // the app tells who votes
  });
});

describe("prices by length", () => {
  test("a match shows and takes the prices of its length", () => {
    const short = create("alice", Race.Goblin);
    join(short, "bob", Race.Goblin);
    const medium = M.newMatch(2, Format.Duel, Length.Medium, now, player("carol", Race.Goblin));
    medium.trolls = [];
    M.join(medium, player("dave", Race.Goblin), -1, now);
    wait(10);
    const at = (m: M.MatchState) => M.view(m, now).players![0]!;
    expect([at(short).nextCost[Building.Prospector], at(short).hireCost, at(short).upgradeCost]).toEqual([
      24_000,
      60_000,
      [20_000, 120_000],
    ]);
    expect([at(medium).nextCost[Building.Prospector], at(medium).hireCost, at(medium).upgradeCost]).toEqual([
      48_000,
      120_000,
      [40_000, 240_000],
    ]); // 80 % in 5 minutes
    M.build(short, "alice", Building.Prospector, now);
    M.build(medium, "carol", Building.Prospector, now);
    expect([at(short).stock, at(medium).stock]).toEqual([76_000, 52_000]);
  });
});

describe("heroes", () => {
  test("hire and level up", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    let me = seat(m, 0);
    expect([view(m).maxHeroes, view(m).maxHeroLevel]).toEqual([3, 5]);
    expect(me.hireCost).toBe(60_000); // 150 at 40 % in 3 minutes
    expect(me.milestone).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(me.nextMilestone).toEqual([0, 10, 10, 10, 0, 0, 0]);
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

    give(m, 0, 50);
    expect(() => hire(m, "alice", Hero.Foreman)).toThrow("not enough gems");
    give(m, 0, 10_000);
    hire(m, "alice", Hero.Foreman);
    expect(() => hire(m, "alice", Hero.Foreman)).toThrow("this hero is already hired");
    me = seat(m, 0);
    expect(me.hireCost).toBe(240_000);
    expect(me.heroes[0]!.level).toBe(1);
    expect(me.heroes[0]!.levelCost).toBe(120_000); // an economy hero's levels cost twice as much: 300 at 40 %

    levelUp(m, "alice", Hero.Foreman); // 120
    hire(m, "alice", Hero.Engineer); // 240 (600)
    hire(m, "alice", Hero.Sentinel); // 960 (2400)
    expect(() => hire(m, "alice", Hero.Pilferer)).toThrow("no room left in the tavern");
    me = seat(m, 0);
    expect(me.stock).toBe(8_620_000);
    expect(me.hireCost).toBe(0);
    expect(me.heroes[0]!.level).toBe(2);
    expect(me.heroes[1]!.levelCost).toBe(120_000); // the Engineer, hired second, levels at the Foreman's price

    expect(() => levelUp(m, "alice", Hero.Pilferer)).toThrow("hire this hero first");
    expect(() => useHero(m, "alice", Hero.Pilferer)).toThrow("hire this hero first");
    expect(() => hire(m, "alice", 6)).toThrow("unknown hero");

    useHero(m, "alice", Hero.Sentinel);
    expect(seat(m, 0).heroes[Hero.Sentinel]!.until).toBe(now + 9);
  });

  test("Overtime and Automaton", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 10_000);
    give(m, 1, 10_000);
    build(m, "alice", Building.Prospector);
    build(m, "alice", Building.Prospector);
    hire(m, "alice", Hero.Foreman);
    expect(seat(m, 0).rate).toBe(3_200); // 1 + 2 × 1 × 1.10

    useHero(m, "alice", Hero.Foreman);
    expect(seat(m, 0).rate).toBe(5_400); // the buildings' 2.2 g/s, doubled
    expect(() => useHero(m, "alice", Hero.Foreman)).toThrow("this hero is recharging");
    wait(9);
    expect(seat(m, 0).rate).toBe(3_200);

    hire(m, "alice", Hero.Engineer);
    useHero(m, "alice", Hero.Engineer);
    expect(seat(m, 0).rate).toBe(4_264); // 2 clicks of 0.532 gems per second

    hire(m, "bob", Hero.Foreman);
    expect(() => useHero(m, "bob", Hero.Foreman)).toThrow("build something for the Foreman to boost");
  });

  test("Pack and the Rat Tamer", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 10_000);
    hire(m, "alice", Hero.RatTamer);
    expect(seat(m, 0).ratsLoss).toEqual([0, 400]); // 40 % with the Rat Tamer

    attack(m, "alice", 1, AttackKind.Rats); // 38 gems, and the Rats cool down
    useHero(m, "alice", Hero.RatTamer, 1); // free, whatever the cooldown
    expect(seat(m, 0).stock).toBe(9_902_000); // 10000 − 60 for the Rat Tamer − 38
    expect(() => attack(m, "alice", 1, AttackKind.Raid)).toThrow("too many attacks in flight");

    wait(12); // both waves land: 40 % of 1 g/s, then 40 % of the 0.6 g/s left
    expect(seat(m, 0).rate).toBe(1_640);
    expect(seat(m, 1).rate).toBe(360);
  });

  test("Wallwalk and the Pilferer", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    build(m, "bob", Building.Strongbox); // a Dwarf's first Strongbox protects 36 %
    give(m, 0, 10_000);
    give(m, 1, 400);
    hire(m, "alice", Hero.Pilferer);
    expect(seat(m, 0).raidLoot).toEqual([0, 132_800]); // 415 at arrival, 64 % open, 25 % of it, +100 %

    useHero(m, "alice", Hero.Pilferer);
    expect(seat(m, 0).wallwalk).toBe(true);
    expect(seat(m, 0).raidLoot).toEqual([0, 156_000]); // the Strongbox no longer counts: 207.5 gems, capped at 3 × 52
    expect(seat(m, 0).attackCost[AttackKind.Raid]).toBe(0); // and the raid is free
    expect(() => useHero(m, "alice", Hero.Pilferer)).toThrow("this hero is recharging");

    attack(m, "alice", 1, AttackKind.Raid);
    expect(seat(m, 0).wallwalk).toBe(false);
    expect(seat(m, 0).stock).toBe(9_940_000); // 10000 − 60 for the Pilferer, nothing for the raid
    wait(15);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 156_000 }));
  });

  test("Return to Sender", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 1_000);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.Sentinel);
    attack(m, "alice", 1, AttackKind.Raid); // 52 gems, lands in 15 s
    wait(10);
    useHero(m, "bob", Hero.Sentinel); // open for 9 s: the raid lands inside
    wait(10);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "returned", from: 0, to: 1 }));
    // The raid hits alice instead: 25 % of her 963 gems, capped at 3 × 52; the thieves run to bob.
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 1, to: 0, amount: 156_000 }));
    expect(view(m).intrusions![0]).toMatchObject({ from: 1, to: 0 });
    expect(seat(m, 0).stock).toBe(812_000);
    wait(8);
    expect(seat(m, 1).stock).toBe(10_124_000); // 10000 − 60 + 28 s + 156
  });

  test("Hunt and the Ferret Breeder", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.FerretBreeder);
    expect(seat(m, 1).tapPower).toBe(20_800); // a Dwarf's 1.3, and the Ferret Breeder's +60 %
    expect(() => useHero(m, "bob", Hero.FerretBreeder)).toThrow("there are no rats, thieves, traps or tremors to hunt");

    attack(m, "alice", 1, AttackKind.Rats);
    wait(12);
    expect(seat(m, 1).rate).toBe(750);
    expect(seat(m, 1).heroes[Hero.FerretBreeder]!.value).toBe(6); // a Hunt would chase six rats

    useHero(m, "bob", Hero.FerretBreeder);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "hunt", from: 1, to: 1, amount: 6 }));
    expect(seat(m, 1).rate).toBe(1_000);
    expect(seat(m, 0).rate).toBe(1_000); // alice no longer feeds on bob
    expect(m.seats[1]!.tally![M.Stat.Chased]).toBe(6);
  });

  test("the Sentinel slows the thieves", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.Sentinel);
    expect(seat(m, 1).thievesRun).toBe(10); // 8 s, 30 % longer
    attack(m, "alice", 1, AttackKind.Raid);
    wait(15);
    expect(view(m).intrusions![0]!.until).toBe(now + 10);
  });
});

describe("paths at milestones", () => {
  test("a path is free, once the milestone is reached, once per fork, and seen by everyone", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    give(m, 0, 2_000);
    expect(() => M.choosePath(m, "alice", Fork.Prospectors, 1, now)).toThrow("reach the milestone first");
    for (let i = 0; i < 10; i++) build(m, "alice", Building.Prospector);
    expect(seat(m, 0).forkOpen).toEqual([true, false, false]);
    expect(seat(m, 0).pathGain[0]![0]).toBe(10_000); // Deep Veins: +10 g/s now
    const stock = seat(m, 0).stock;
    expect(() => M.choosePath(m, "alice", 3, 1, now)).toThrow("unknown fork");
    expect(() => M.choosePath(m, "alice", Fork.Prospectors, 3, now)).toThrow("unknown path");
    M.choosePath(m, "alice", Fork.Prospectors, 1, now);
    expect(seat(m, 0).stock).toBe(stock);
    expect(seat(m, 0).rate).toBe(31_000);
    expect(seat(m, 1).paths).toEqual([0, 0, 0]);
    expect(view(m).players![0]!.paths).toEqual([1, 0, 0]); // bob reads it too
    expect(seat(m, 0).forkOpen).toEqual([false, false, false]);
    expect(() => M.choosePath(m, "alice", Fork.Prospectors, 2, now)).toThrow(
      "a path was already taken at this milestone",
    );
  });

  test("Final Rush: taps mine twice as much in the last 30 seconds only", () => {
    const m = duel(Race.Goblin, Race.Gnome);
    give(m, 0, 2_000); // Instinct 1 and 2: 300 + 750 gems
    M.upgrade(m, "alice", Upgrade.Instinct, now);
    M.upgrade(m, "alice", Upgrade.Instinct, now);
    M.choosePath(m, "alice", Fork.Instinct, 2, now);
    const gain = seat(m, 0).clickGain;
    expect(view(m).finalRushSeconds).toBe(30);
    wait(180 - 31);
    expect(seat(m, 0).clickGain).toBe(gain);
    wait(1);
    expect(seat(m, 0).clickGain).toBe(gain * 2);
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
  const bot = (race: Race): M.Joiner => ({ ...player("bot", race), bot: true });

  test("a level is played alone against a bot, with its own length, stock and rules", () => {
    const m = M.newLevelMatch(1, now, player("alice", Race.Sprite), def);
    expect(() => join(m, "bob", Race.Gnome)).toThrow("a story level is played alone, against a bot");
    M.join(m, bot(Race.Gnome), -1, now);
    wait(10);
    expect(view(m).status).toBe("running");
    expect(view(m).endAt).toBe(now + 120);
    expect([seat(m, 0).stock, seat(m, 1).stock]).toEqual([50 * MG, 50 * MG]);
    expect(seat(m, 0).allowed).toEqual({ open: def.open, attacks: 0, tap: true, chase: true });
    expect(seat(m, 1).allowed).toEqual({ open: def.open, attacks: 1 << AttackKind.Rats, tap: true, chase: true });
    expect(view(m).trolls).toEqual([]);
    // Traps last as long as the engine makes them last in a level (the story's pace), not by the level's length.
    expect(view(m).trapSettings.map((trap) => trap.lasts)).toEqual(
      [0, 1, 2].map((setting) => R.trapSetting(setting, R.StoryPace).lasts),
    );
    expect(() => build(m, "alice", Building.MineShaft)).toThrow("not open in this level");
    expect(() => M.upgrade(m, "alice", Upgrade.Instinct, now)).toThrow("not open in this level");
    expect(() => hire(m, "alice", Hero.Foreman)).toThrow("not open in this level");
    expect(() => attack(m, "alice", 1, AttackKind.Rats)).toThrow("this attack is not open in this level");
    expect(() => attack(m, "bot", 0, AttackKind.Raid)).toThrow("this attack is not open in this level");
    give(m, 0, 1_000);
    give(m, 1, 1_000);
    attack(m, "bot", 0, AttackKind.Rats);
    build(m, "alice", Building.Prospector);
    expect(view(m).campaign).toMatchObject({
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
      const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), def);
      M.join(m, bot(Race.Gnome), -1, now);
      wait(10 + 20); // 20 s of clicking in hand
      mine(m, "alice", mined * MG);
      expect(view(m).campaign!.value).toBe(mined * MG);
      // A goal counted as it goes is reached as soon as the value gets there.
      expect(view(m).campaign!.reached).toBe(mined * MG >= def.target);
      wait(100 + R.MineGrace);
      settle(m);
      return m.level!.result!;
    };
    // 50 gems to start, the mined gems, and 120 s of the Burrow.
    expect(play(30)).toEqual({ cleared: true, stars: 2, hoard: 200 * MG, value: 30 * MG });
    expect(play(10)).toEqual({ cleared: false, stars: 0, hoard: 180 * MG, value: 10 * MG });
    // A goal decided at the end, as a win, is not reached before the end, whatever the hoard.
    const win = M.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, goal: Goal.Win, target: 0 });
    M.join(win, bot(Race.Gnome), -1, now);
    wait(10);
    give(win, 0, 1_000);
    expect(view(win).campaign!.reached).toBe(false);
    wait(120 + R.MineGrace);
    settle(win);
    expect(win.level!.result!.cleared).toBe(true);
    expect(view(win).campaign!.reached).toBe(true);
    // Two trolls at a quarter and three quarters of the level.
    const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, trolls: 2 });
    expect(m.trolls!.map((x) => x.offset)).toEqual([30, 90]);
  });

  test("its multipliers: taps on the crystal, prices and production for the player, production and stock for the bot; the price shown is paid", () => {
    const start = (rules: Partial<LevelDef>) => {
      const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, ...rules });
      M.join(m, bot(Race.Gnome), -1, now);
      return m;
    };
    const plain = start({});
    const odd = start({ tapBP: 20_000, buildBP: 15_000, prodBP: 5_000, botProdBP: 20_000, botStock: 300 * MG });
    wait(10);
    expect(seat(odd, 0).clickGain).toBe(2 * seat(plain, 0).clickGain);
    const price = seat(plain, 0).nextCost[Building.Prospector]!;
    expect(seat(odd, 0).nextCost[Building.Prospector]).toBe(Math.floor((price * 15_000) / 10_000));
    expect([seat(plain, 1).stock, seat(odd, 1).stock]).toEqual([50 * MG, 300 * MG]);
    // A Prospector's production: halved for the player, doubled for the bot; the Burrow's stays.
    const added = [plain, odd].map((m) => {
      give(m, 0, 1_000);
      give(m, 1, 1_000);
      const before = [seat(m, 0).rate, seat(m, 1).rate];
      const shown = seat(m, 0).nextCost[Building.Prospector]!;
      build(m, "alice", Building.Prospector);
      build(m, "bot", Building.Prospector);
      expect(seat(m, 0).stock).toBe(1_000 * MG - shown);
      return [seat(m, 0).rate - before[0]!, seat(m, 1).rate - before[1]!];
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
    const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, flags: NoTap | NoChase });
    M.join(m, bot(Race.Gnome), -1, now);
    wait(10 + 5);
    expect(seat(m, 0).allowed).toMatchObject({ tap: false, chase: false });
    expect(seat(m, 1).allowed).toMatchObject({ tap: true, chase: true });
    expect(() => mine(m, "alice", MG)).toThrow("tapping the crystal is not open in this level");
    expect(() => M.chase(m, "alice", 1, 0, 1, now)).toThrow("chasing by hand is not open in this level");
    expect(mine(m, "bot", MG)).toBe(MG);
  });

  test("a second goal is needed as well, and a level may impose the player's race", () => {
    const both = { ...def, goal2: Goal.Prospectors, target2: 1 };
    const play = (prospector: boolean) => {
      const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), both);
      M.join(m, bot(Race.Gnome), -1, now);
      wait(10 + 20);
      mine(m, "alice", 30 * MG);
      if (prospector) {
        give(m, 0, 1_000);
        build(m, "alice", Building.Prospector);
      }
      expect(view(m).campaign).toMatchObject({
        goal: Goal.HandMined,
        value: 30 * MG,
        goal2: Goal.Prospectors,
        target2: 1,
        value2: prospector ? 1 : 0,
      });
      wait(100 + R.MineGrace);
      settle(m);
      return m.level!.result!;
    };
    expect(play(false)).toMatchObject({ cleared: false, stars: 0, value2: 0 });
    expect(play(true)).toMatchObject({ cleared: true, value2: 1 });
    const golems = { ...def, you: Race.Dwarf };
    expect(() => M.newLevelMatch(1, now, player("alice", Race.Gnome), golems)).toThrow(
      "this level is played with another race",
    );
    expect(M.newLevelMatch(1, now, player("alice", Race.Dwarf), golems).seats[0]!.race).toBe(Race.Dwarf);
  });
});

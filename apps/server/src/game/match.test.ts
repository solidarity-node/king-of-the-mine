// The match engine, ported with its tests from the Gno realm clickerwars/v1
// when the matches left the chain. The commit-reveal of the races is gone:
// the server is the referee, so a race stays secret until the lobby is full,
// and the countdown starts then.

import { beforeEach, describe, expect, test } from "vitest";
import { AttackKind, Building, Fork, Format, Goal, Hero, Length, OpenPickaxe, Race, Upgrade, type LevelDef } from "@clickerwars/core";
import * as M from "./match.ts";
import * as R from "./rules.ts";
import { MG } from "./rules.ts";

let now = 0;
let nextId = 0;
const wait = (seconds: number) => {
  now += seconds;
};
const player = (address: string, race: Race): M.Joiner => ({ address, playerId: ++nextId, name: address, race, bot: false });

/** A match without its trolls, so that each test sees only what it tests; the troll tests put them back. */
const create = (who: string, race: Race, format = Format.Duel) => {
  const m = M.newMatch(1, format, Length.Short, now, player(who, race));
  m.trolls = [];
  return m;
};
const join = (m: M.MatchState, who: string, race: Race, team = -1) => M.join(m, player(who, race), team, now);

/** A running 1v1 of 4 minutes between alice (seat 0) and bob (seat 1), at its start. */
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

    build(m, "alice", Building.Prospector); // 60 gems
    expect(seat(m, 0).stock).toBe(100_000);
    wait(10);
    expect(seat(m, 0).stock).toBe(120_300); // 10 s × (1 + 1 × 1.03) g/s

    expect(mine(m, "alice", 30_000)).toBe(30_000); // 30 gems mined by hand, in one save
    expect(seat(m, 0).stock).toBe(150_300);
    expect(() => settle(m)).toThrow("the match has not ended");

    wait(170); // 240 s in all
    expect(view(m).status).toBe("ended");
    expect(() => build(m, "alice", Building.Prospector)).toThrow("the match is not running");
    expect(() => settle(m)).toThrow("the last mined gems may still arrive");
    wait(10);
    expect(() => mine(m, "alice", 1_000)).toThrow("the match is not running");

    settle(m);
    const v = view(m);
    expect(v.status).toBe("settled");
    expect(v.winner).toBe(0);
    expect(v.summary!.map((p) => p.score)).toEqual([495_400, 340_000]); // 150.3 + 170 s × 2.03; 100 + 240 s × 1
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
    expect([v.ratsDuration, v.raidShieldDuration, v.caveInDuration, v.sendFeeBP, v.chaseShareBP]).toEqual([36, 24, 32, 2_000, 10_000]);
    expect([v.maxClicksPerSecond, v.mineWindow, v.mineGrace]).toEqual([3, 60, 10]);
    expect(v.endAt - v.startAt).toBe(240);
    expect(seat(m, 0).buildingGain).toEqual([0, 1030, 5150, 30900, 0, 0]); // Gnome: buildings +3 %
    expect(seat(m, 1).buildingGain).toEqual([0, 1000, 5000, 30000, 0, 0]);
    expect(seat(m, 0).attackTravel).toEqual([16, 20, 24]);
    expect(seat(m, 1).attackTravel).toEqual([11, 14, 16]); // Goblins travel 30 % faster
    expect(seat(m, 0).protection).toBe(0);
    build(m, "alice", Building.Strongbox);
    expect(seat(m, 0).protection).toBe(3_000);
  });

  test("a read never changes the match", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20);
    const before = structuredClone(m);
    expect(seat(m, 1).stock).toBe(90_000); // the raid shows before anyone acts
    expect(m).toEqual(before);
  });
});

describe("mining and upgrades", () => {
  test("the clicking bank", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect(() => mine(m, "alice", 0)).toThrow("mine at least one milli-gem");
    expect(mine(m, "alice", 3_000)).toBe(0); // no clicking time in hand at the start

    wait(10); // 10 s of clicking in hand
    expect(mine(m, "alice", 3_195)).toBe(3_195); // 3 clicks of 1.065 gems (Sprite)
    expect(mine(m, "bob", 10_000)).toBe(10_000); // 10 clicks of 1 gem
    expect(seat(m, 0).stock).toBe(113_195);
    expect(seat(m, 1).stock).toBe(120_000);
    expect(seat(m, 0).clickGain).toBe(1_065);
    expect([seat(m, 0).minedAt, seat(m, 0).mineBank]).toEqual([now, 9_000]); // 1 s of 10 used
    expect(mine(m, "alice", 1_000_000)).toBe(28_755); // the 9 s left: 27 clicks of 1.065 gems
    expect(mine(m, "alice", 1_000)).toBe(0);

    M.upgrade(m, "alice", Upgrade.Pickaxe, now); // 50 gems
    let me = seat(m, 0);
    expect(me.stock).toBe(91_950);
    expect(me.upgrades).toEqual([1, 0]);
    expect(me.upgradeCost).toEqual([80_000, 300_000]);
    expect(me.clickGain).toBe(2_130);
    expect(me.clickGainAfter).toEqual([3_195, 2_236]);

    wait(5);
    expect(mine(m, "alice", 100_000)).toBe(31_950); // no more than clicking could mine
    expect(seat(m, 0).stock).toBe(128_900);

    wait(5);
    expect(mine(m, "alice", 1_000)).toBe(1_000);
    expect(() => M.upgrade(m, "alice", 2, now)).toThrow("unknown upgrade");

    wait(100); // the bank holds a minute at most
    // 60 s × 3 clicks × 2.13 gems, less one milli-gem: the bank kept 4.843 s from before, worth 30.946 gems once rounded.
    expect(mine(m, "alice", 1_000_000)).toBe(383_399);
    me = seat(m, 0);
    expect(me.mineBank).toBe(0);
  });

  // The cheat of the review of 1 December: keep a minute of taps, buy a
  // Pickaxe, then claim the minute at the new price of a tap.
  test("taps kept for later are paid at what a tap was worth when they came", () => {
    const m = duel(Race.Gnome, Race.Gnome);
    wait(60); // a minute of taps in hand, at 1 gem each
    M.upgrade(m, "alice", Upgrade.Pickaxe, now); // from now on, a tap is worth 2 gems
    expect(seat(m, 0).clickGain).toBe(2_000);
    expect(mine(m, "alice", 1_000_000)).toBe(180_000); // 60 s × 3 clicks × 1 gem, not × 2
    wait(10);
    expect(mine(m, "alice", 1_000_000)).toBe(60_000); // the taps after the Pickaxe: 10 s × 3 × 2 gems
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
    wait(210);
    expect(mine(m, "alice", 30_000)).toBe(30_000);
    wait(30);
    expect(view(m).status).toBe("ended");
    wait(5);
    // 50 s were left after the first save, and the bank filled for 30 s until the end, not after: a minute at most.
    expect(mine(m, "alice", 1_000_000)).toBe(180_000);
    expect(mine(m, "alice", 1_000)).toBe(0);
    wait(5);
    settle(m);
    expect(view(m).summary![0]!.score).toBe(550_000); // 100 + 240 s × 1 + 30 + 180
  });
});

describe("attacks and intruders", () => {
  test("rats land as six rats, each eating a share until chased or gone", () => {
    const m = duel(Race.Sprite, Race.Gnome); // both produce 1 g/s; bob's click yields 1 gem
    expect(seat(m, 0).ratsLoss).toEqual([0, 250]);
    attack(m, "alice", 1, AttackKind.Rats); // 30 + 8 s × 1 g/s = 38 gems
    expect(seat(m, 0).stock).toBe(62_000);
    expect(view(m).incoming![0]).toMatchObject({ id: 1, kind: 0, from: 0, to: 1, arriveAt: now + 16 });
    expect(() => attack(m, "alice", 1, AttackKind.Rats)).toThrow("this attack is cooling down");

    wait(16); // the rats land; the read applies them
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_250, 750]);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "rats", from: 0, to: 1, amount: 250 }));
    expect(view(m).incoming).toEqual([]);
    // 38 gems of attack against a 1-gem click: 6 taps a rat.
    expect(view(m).intrusions![0]).toMatchObject({
      id: 1, kind: AttackKind.Rats, from: 0, to: 1, landedAt: now, until: now + 36, maxHealth: 60_000,
      health: [60_000, 60_000, 60_000, 60_000, 60_000, 60_000], share: [42, 42, 42, 42, 41, 41], overAt: 0,
    });

    wait(36); // nobody chased them: they leave
    expect(seat(m, 0).stock).toBe(123_000); // 62 + 16 s × 1 + 36 s × 1.25
    expect(seat(m, 1).stock).toBe(143_000); // 100 + 16 s × 1 + 36 s × 0.75
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 9_000, potential: 9_000 });
  });

  test("taps from the mining bank chase a rat out; it stops eating at once", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    attack(m, "alice", 1, AttackKind.Rats);
    wait(16); // bob has 16 s of clicking in his bank: 48 taps
    expect(() => M.chase(m, "bob", 1, -1, 1, now)).toThrow("unknown intruder");
    expect(() => M.chase(m, "bob", 1, 0, 0, now)).toThrow("tap at least once");
    expect(M.chase(m, "bob", 1, 0, 4, now)).toBe(4); // 4 of the 6 taps the first rat takes
    expect(view(m).intrusions![0]!.health[0]).toBe(20_000);
    expect(M.chase(m, "bob", 1, 0, 10, now)).toBe(2); // only what it still needs
    expect(view(m).intrusions![0]!.chasedAt[0]).toBe(now);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_208, 792]); // its 0.042 g/s come back
    expect(M.chase(m, "bob", 1, 0, 1, now)).toBe(0); // gone already: a late tap counts for nothing
    expect(M.chase(m, "alice", 1, 1, 1, now)).toBe(0); // not in her mine
    expect(seat(m, 1).mineBank).toBe(13_999); // 6 taps: 2 s of clicking

    for (let i = 1; i < 6; i++) M.chase(m, "bob", 1, i, 6, now);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_000, 1_000]);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 0, potential: 9_000 });
    expect(m.seats[1]!.tally![M.Stat.Chased]).toBe(6);
    // The bank holds 3 taps a second: a player who just mined it all has few taps to chase with.
    expect(seat(m, 1).mineBank).toBe(3_999);
  });

  test("a raid: thieves carry the loot to the bridge, and each one caught drops its sack", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    expect(seat(m, 0).raidLoot).toEqual([0, 30_000]); // 25 % of bob's 120 gems at arrival
    attack(m, "alice", 1, AttackKind.Raid); // 40 + 12 s × 1 g/s = 52 gems
    expect(seat(m, 0).stock).toBe(48_000);
    wait(20);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 30_000 }));
    expect(seat(m, 1).stock).toBe(90_000); // the thieves took 30 gems at once
    expect(seat(m, 0).stock).toBe(68_000); // the loot is on its way
    const x = view(m).intrusions![0]!;
    expect(x).toMatchObject({ kind: AttackKind.Raid, until: now + 8, maxHealth: 60_000, share: [6_000, 6_000, 6_000, 6_000, 6_000] });
    expect(m.events.length).toBe(1); // reads never write
    expect(m.seats[1]!.stock).toBe(100_000);

    // Another raid now would land inside the 24 s shield.
    m.seats[0]!.stock += 1_000_000 * MG;
    m.seats[0]!.cooldowns[1] = 0;
    attack(m, "alice", 1, AttackKind.Raid);

    M.chase(m, "bob", x.id, 0, 6, now);
    M.chase(m, "bob", x.id, 1, 6, now); // two thieves caught
    expect(seat(m, 1).stock).toBe(102_000);
    wait(8); // the three others cross the bridge
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_escaped", from: 0, to: 1, amount: 18_000 }));
    expect(seat(m, 0).stock).toBe(1_000_000_000 + 68_000 - 52_000 + 8_000 + 18_000);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 18_000, potential: 30_000 });
    M.resolveUntil(m, now);
    expect(m.seats[0]!.tally![M.Stat.Stolen]).toBe(18_000);
    expect(m.seats[1]!.tally![M.Stat.Lost]).toBe(18_000);
    expect(m.seats[1]!.tally![M.Stat.Chased]).toBe(2);

    wait(12);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_blocked", from: 0, to: 1 }));
  });

  test("thieves still in the mine at the end drop their sacks", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    wait(215);
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20); // it lands 5 s before the end; thieves need 8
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
    build(m, "bob", Building.Strongbox); // 100 gems: none left
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20);
    expect(seat(m, 1).stock).toBe(16_800); // 20 gems, 36 % protected: 25 % of 12.8 is 3.2
  });

  test("rats count the gems they divert while they run; a Hunt cuts them short", () => {
    const m = duel(Race.Sprite, Race.Dwarf); // both produce 1 g/s
    attack(m, "alice", 1, AttackKind.Rats);
    wait(16 + 36); // they land, then run 36 s at 0.25 g/s
    M.resolveUntil(m, now);
    expect(m.seats[0]!.tally![M.Stat.Stolen]).toBe(9_000);
    expect(m.seats[1]!.tally![M.Stat.Lost]).toBeGreaterThan(0);
    mine(m, "bob", 5_000);
    expect(m.seats[1]!.tally![M.Stat.HandMined]).toBeGreaterThan(0);

    const h = duel(Race.Sprite, Race.Dwarf);
    give(h, 1, 10_000);
    hire(h, "bob", Hero.FerretBreeder);
    attack(h, "alice", 1, AttackKind.Rats);
    wait(16 + 10);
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
    wait(225); // 15 s before the end, and a raid travels 20 s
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
    expect(view(m).incoming![0]).toMatchObject({ kind: AttackKind.CaveIn, from: 0, to: 1, arriveAt: now + 24 });
    expect(() => attack(m, "alice", 1, AttackKind.CaveIn)).toThrow("this attack is cooling down");
    wait(24);
    expect(seat(m, 1).rate).toBe(2_000); // the Mine Shaft stops, for 32 s at most
    expect(log(m).at(-1)).toMatchObject({ what: "cave_in", from: 0, to: 1, amount: 5_000 });
    expect(seat(m, 0).caveInLoss[1]).toBe(1_000); // the next would take the Prospector
    expect(seat(m, 1).effects).toEqual([{ start: now, end: now + 32, delta: -5_000, source: 1, building: Building.MineShaft }]);
    // 48 gems against a 1-gem click, over 4 rocks: 12 taps each, the most; a Dwarf's tap counts 1.5.
    const x = view(m).intrusions![0]!;
    expect(x).toMatchObject({ kind: AttackKind.CaveIn, building: Building.MineShaft, loss: 5_000, maxHealth: 120_000 });
    for (const i of [0, 1, 2]) expect(M.chase(m, "bob", x.id, i, 8, now)).toBe(8);
    expect(seat(m, 1).rate).toBe(2_000); // it runs again only when the last rock goes
    M.chase(m, "bob", x.id, 3, 8, now);
    expect(seat(m, 1).rate).toBe(7_000);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 0, potential: 160_000 });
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
    M.attack(m, "alice", 1, AttackKind.Trap, now, 0); // a Jaw trap: 25 + 7 s × 1 g/s
    expect(seat(m, 0).stock).toBe(68_000);
    expect(view(m).incoming![0]).toMatchObject({ kind: AttackKind.Trap, setting: 0, arriveAt: now + 16 });
    // What alice's next trap would take bob to clear, by setting; nothing for her own seat.
    expect(view(m).players![0]!.trapTaps).toEqual([[], [6, 12, 18]]);
    wait(16);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_000, 500]); // −50 %, and nothing for alice
    expect(log(m).at(-1)).toMatchObject({ what: "trap", from: 0, to: 1, amount: 500 });
    // 32 gems against a 1-gem click: 32 taps, capped at 12, halved for a Jaw trap.
    expect(view(m).intrusions![0]).toMatchObject({ kind: AttackKind.Trap, setting: 0, until: now + 20, maxHealth: 60_000, share: [500] });
    wait(4);
    expect(M.chase(m, "bob", 1, 0, 9, now)).toBe(6);
    expect(seat(m, 1).rate).toBe(1_000);
    expect(view(m).intrusions![0]).toMatchObject({ overAt: now, taken: 2_000, potential: 10_000 });
  });

  test("a Guard post taps the most urgent intruder once a second; 3 at most, priced on production", () => {
    const m = duel(Race.Sprite, Race.Gnome);
    give(m, 1, 10_000);
    expect(seat(m, 1).nextCost[Building.GuardPost]).toBe(65_000); // 50 + 15 s × 1 g/s
    build(m, "bob", Building.GuardPost);
    expect(seat(m, 1).buildings[Building.GuardPost]).toBe(1);
    attack(m, "alice", 1, AttackKind.Trap); // a Jaw trap: 6 taps
    wait(16);
    expect(view(m).intrusions![0]!.health).toEqual([60_000]);
    wait(3);
    expect(view(m).intrusions![0]!.health).toEqual([30_000]); // one tap a second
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
      { at: start + 60, until: start + 100, hp: -1, maxHp: 0, chest: 0, damage: [], over: false },
      { at: start + 180, until: start + 220, hp: -1, maxHp: 0, chest: 0, damage: [], over: false },
    ]);
    expect(() => M.hitTroll(m, "alice", 3, now)).toThrow("there is no troll to hit");
    wait(60);
    // 2 players: 90 hits; its chest: 100 gems and 30 s of their 2 g/s.
    expect(view(m).trolls![0]).toMatchObject({ hp: 90, maxHp: 90, chest: 160_000, damage: [0, 0] });
    expect(log(m).at(-1)).toMatchObject({ what: "troll_up", amount: 160_000 });
    wait(30); // a minute of taps in hand, the most a bank holds
    expect(M.hitTroll(m, "alice", 60, now)).toBe(60);
    expect(M.hitTroll(m, "bob", 90, now)).toBe(30); // only 30 were left
    expect(log(m).at(-1)).toMatchObject({ what: "troll_down", from: 1, amount: 160_000 });
    // alice: 190 gems at 90 s, plus 2/3 of the chest; bob: 1/3.
    expect(seat(m, 0).stock).toBe(190_000 + 106_666);
    expect(seat(m, 1).stock).toBe(190_000 + 53_333);
    expect(seat(m, 1).mineBank).toBe(50_000); // 30 hits took 10 s of taps, which do not mine
  });

  test("a troll that stays takes from the player who hit it least", () => {
    const m = withTrolls();
    wait(60);
    wait(5);
    M.hitTroll(m, "alice", 3, now);
    wait(35); // the troll leaves at 100 s
    expect(log(m).at(-1)).toMatchObject({ what: "troll_pillage", to: 1, amount: 30_000 }); // 15 % of bob's 200 gems
    expect(seat(m, 1).stock).toBe(170_000);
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
    expect(seat(m, 0).sendReadyAt).toBe(now + 24);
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
    expect(convoy).toMatchObject({ kind: AttackKind.Convoy, from: 0, to: 1, gems: 460_000, arriveAt: now + 20 }); // everyone sees it
    expect(() => M.intercept(m, "a2", convoy.id, now)).toThrow("intercept the other team's convoys");
    M.intercept(m, "b1", convoy.id, now); // as much as a raid: 40 + 12 s × 1 g/s
    expect(seat(m, 2).stock).toBe(948_000);
    expect(M.view(m, now).incoming![0]).toMatchObject({ kind: AttackKind.Intercept, from: 2, to: 1, convoy: convoy.id, arriveAt: now + 10 }); // it lands first
    wait(10);
    expect(log(m).at(-1)).toMatchObject({ what: "intercept", from: 2, to: 1, amount: 230_000 }); // half of it
    wait(10);
    expect(log(m).at(-1)).toMatchObject({ what: "convoy", from: 0, to: 1, amount: 230_000 });

    // Launched too late, an interception cannot catch the convoy.
    wait(14);
    M.send(m, "a1", 1, 100_000, now, true);
    const next = M.view(m, now).incoming![0]!.id;
    wait(10);
    expect(() => M.intercept(m, "b2", next, now)).toThrow("too late to catch this convoy");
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
    attack(m, "alice", 1, AttackKind.Raid); // 140 − 52 = 88; lands at +60
    wait(10);
    surrender(m, "bob"); // bob leads with 150 gems, but gives up
    expect(view(m).status).toBe("ended");
    expect(view(m).forfeitTeam).toBe(1);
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
    expect(view(m).forfeitTeam).toBe(1);
    wait(10);
    settle(m);
    expect(view(m).winner).toBe(0);
  });
});

describe("heroes", () => {
  test("hire and level up", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    let me = seat(m, 0);
    expect([view(m).maxHeroes, view(m).maxHeroLevel]).toEqual([3, 5]);
    expect(me.hireCost).toBe(150_000);
    expect(me.milestone).toEqual([1, 1, 1, 1, 1, 1]);
    expect(me.nextMilestone).toEqual([0, 10, 10, 10, 0, 0]);
    // Before hiring, a hero shows its level-1 values: the Foreman's Overtime.
    expect(me.heroes[0]).toEqual({
      level: 0, readyAt: 0, until: 0, levelCost: 0, passive: 1000, passiveNext: 1500,
      duration: 12, durationNext: 14, cooldown: 72, cooldownNext: 72, value: 0,
    });

    expect(() => hire(m, "alice", Hero.Foreman)).toThrow("not enough gems");
    give(m, 0, 10_000);
    hire(m, "alice", Hero.Foreman);
    expect(() => hire(m, "alice", Hero.Foreman)).toThrow("this hero is already hired");
    me = seat(m, 0);
    expect(me.hireCost).toBe(600_000);
    expect(me.heroes[0]!.level).toBe(1);
    expect(me.heroes[0]!.levelCost).toBe(150_000);

    levelUp(m, "alice", Hero.Foreman); // 150, the price of its hiring
    hire(m, "alice", Hero.Engineer); // 600
    hire(m, "alice", Hero.Sentinel); // 2400
    expect(() => hire(m, "alice", Hero.Pilferer)).toThrow("no room left in the tavern");
    me = seat(m, 0);
    expect(me.stock).toBe(6_700_000);
    expect(me.hireCost).toBe(0);
    expect(me.heroes[0]!.level).toBe(2);
    expect(me.heroes[1]!.levelCost).toBe(600_000); // the Engineer, hired second

    expect(() => levelUp(m, "alice", Hero.Pilferer)).toThrow("hire this hero first");
    expect(() => useHero(m, "alice", Hero.Pilferer)).toThrow("hire this hero first");
    expect(() => hire(m, "alice", 6)).toThrow("unknown hero");

    useHero(m, "alice", Hero.Sentinel);
    expect(seat(m, 0).heroes[Hero.Sentinel]!.until).toBe(now + 12);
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
    wait(12);
    expect(seat(m, 0).rate).toBe(3_200);

    hire(m, "alice", Hero.Engineer);
    useHero(m, "alice", Hero.Engineer);
    expect(seat(m, 0).rate).toBe(6_395); // 3 clicks of 1.065 gems per second

    hire(m, "bob", Hero.Foreman);
    expect(() => useHero(m, "bob", Hero.Foreman)).toThrow("build something for the Foreman to boost");
  });

  test("Pack and the Rat Tamer", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 10_000);
    hire(m, "alice", Hero.RatTamer);
    expect(seat(m, 0).ratsLoss).toEqual([0, 300]); // 30 % with the Rat Tamer

    attack(m, "alice", 1, AttackKind.Rats); // 38 gems, and the Rats cool down
    useHero(m, "alice", Hero.RatTamer, 1); // free, whatever the cooldown
    expect(seat(m, 0).stock).toBe(9_812_000);
    expect(() => attack(m, "alice", 1, AttackKind.Raid)).toThrow("too many attacks in flight");

    wait(16); // both waves land: 30 % of 1 g/s, then 30 % of the 0.7 g/s left
    expect(seat(m, 0).rate).toBe(1_510);
    expect(seat(m, 1).rate).toBe(490);
  });

  test("Wallwalk and the Pilferer", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    build(m, "bob", Building.Strongbox); // a Dwarf's first Strongbox protects 36 %
    give(m, 0, 10_000);
    give(m, 1, 500);
    hire(m, "alice", Hero.Pilferer);
    expect(seat(m, 0).raidLoot).toEqual([0, 124_800]); // 520 at arrival, 64 % open, 25 % of it, +50 %

    useHero(m, "alice", Hero.Pilferer);
    expect(seat(m, 0).wallwalk).toBe(true);
    expect(seat(m, 0).raidLoot).toEqual([0, 156_000]); // the Strongbox no longer counts: 195 gems, capped at 3 × 52
    expect(() => useHero(m, "alice", Hero.Pilferer)).toThrow("this hero is recharging");

    attack(m, "alice", 1, AttackKind.Raid);
    expect(seat(m, 0).wallwalk).toBe(false);
    wait(20);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 156_000 }));
  });

  test("Return to Sender", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 1_000);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.Sentinel);
    attack(m, "alice", 1, AttackKind.Raid); // 52 gems, lands in 20 s
    wait(10);
    useHero(m, "bob", Hero.Sentinel); // open for 12 s: the raid lands inside
    wait(10);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "returned", from: 0, to: 1 }));
    // The raid hits alice instead: 25 % of her 968 gems, capped at 3 × 52; the thieves run to bob.
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 1, to: 0, amount: 156_000 }));
    expect(view(m).intrusions![0]).toMatchObject({ from: 1, to: 0 });
    expect(seat(m, 0).stock).toBe(812_000);
    wait(8);
    expect(seat(m, 1).stock).toBe(10_034_000); // 10000 − 150 + 28 s + 156
  });

  test("Hunt and the Ferret Breeder", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.FerretBreeder);
    expect(seat(m, 1).tapPower).toBe(22_500); // a Dwarf's 1.5, and the Ferret Breeder's +50 %
    expect(() => useHero(m, "bob", Hero.FerretBreeder)).toThrow("there are no rats or thieves to hunt");

    attack(m, "alice", 1, AttackKind.Rats);
    wait(16);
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
    expect(seat(m, 1).thievesRun).toBe(12); // 8 s, half as long again
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20);
    expect(view(m).intrusions![0]!.until).toBe(now + 12);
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
    expect(() => M.choosePath(m, "alice", Fork.Prospectors, 2, now)).toThrow("a path was already taken at this milestone");
  });

  test("Final Rush: taps mine 50 % more in the last 20 seconds only", () => {
    const m = duel(Race.Goblin, Race.Gnome);
    give(m, 0, 1_000);
    M.upgrade(m, "alice", Upgrade.Instinct, now);
    M.upgrade(m, "alice", Upgrade.Instinct, now);
    M.choosePath(m, "alice", Fork.Instinct, 2, now);
    const gain = seat(m, 0).clickGain;
    expect(view(m).finalRushSeconds).toBe(20);
    wait(240 - 21);
    expect(seat(m, 0).clickGain).toBe(gain);
    wait(1);
    expect(seat(m, 0).clickGain).toBe(Math.floor((gain * 3) / 2));
  });
});

describe("story levels", () => {
  const def: LevelDef = {
    n: 1, chapter: 1, name: "First Swing", line: "", race: Race.Gnome, bot: 0, seconds: 120, stock: 50 * MG,
    open: OpenPickaxe | (1 << Building.Prospector), attacks: 0, botAttacks: 1 << AttackKind.Rats, trolls: 0,
    goal: Goal.HandMined, target: 20 * MG, stars: [60 * MG, 80 * MG, 1_000 * MG], nuggets: 10, title: "",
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
    expect(seat(m, 0).allowed).toEqual({ open: def.open, attacks: 0 });
    expect(seat(m, 1).allowed).toEqual({ open: def.open, attacks: 1 << AttackKind.Rats });
    expect(view(m).trolls).toEqual([]);
    expect(() => build(m, "alice", Building.MineShaft)).toThrow("not open in this level");
    expect(() => M.upgrade(m, "alice", Upgrade.Instinct, now)).toThrow("not open in this level");
    expect(() => hire(m, "alice", Hero.Foreman)).toThrow("not open in this level");
    expect(() => attack(m, "alice", 1, AttackKind.Rats)).toThrow("this attack is not open in this level");
    expect(() => attack(m, "bot", 0, AttackKind.Raid)).toThrow("this attack is not open in this level");
    give(m, 0, 1_000);
    give(m, 1, 1_000);
    attack(m, "bot", 0, AttackKind.Rats);
    build(m, "alice", Building.Prospector);
    expect(view(m).campaign).toMatchObject({ level: 1, name: "First Swing", goal: Goal.HandMined, target: 20 * MG, value: 0, stars: def.stars });
  });

  test("its result: the goal, then a star for each threshold the hoard reaches", () => {
    const play = (mined: number) => {
      const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), def);
      M.join(m, bot(Race.Gnome), -1, now);
      wait(10 + 20); // 20 s of clicking in hand
      mine(m, "alice", mined * MG);
      expect(view(m).campaign!.value).toBe(mined * MG);
      wait(100 + R.MineGrace);
      settle(m);
      return m.level!.result!;
    };
    // 50 gems to start, the mined gems, and 120 s of the Burrow.
    expect(play(30)).toEqual({ cleared: true, stars: 2, hoard: 200 * MG, value: 30 * MG });
    expect(play(10)).toEqual({ cleared: false, stars: 0, hoard: 180 * MG, value: 10 * MG });
    // Two trolls at a quarter and three quarters of the level.
    const m = M.newLevelMatch(1, now, player("alice", Race.Gnome), { ...def, trolls: 2 });
    expect(m.trolls!.map((x) => x.offset)).toEqual([30, 90]);
  });
});

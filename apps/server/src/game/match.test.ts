// The match engine, ported with its tests from the Gno realm clickerwars/v1
// when the matches left the chain. The commit-reveal of the races is gone:
// the server is the referee, so a race stays secret until the lobby is full,
// and the countdown starts then.

import { beforeEach, describe, expect, test } from "vitest";
import { AttackKind, Building, Format, Hero, Length, Race, Upgrade } from "@clickerwars/core";
import * as M from "./match.ts";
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
const hide = (m: M.MatchState, who: string) => M.hide(m, who, now);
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
    expect([v.ratsDuration, v.hideDuration, v.raidShieldDuration, v.caveInDuration, v.sendFeeBP]).toEqual([36, 16, 24, 32, 2_000]);
    expect([v.maxClicksPerSecond, v.mineWindow, v.mineGrace]).toEqual([3, 60, 10]);
    expect(v.endAt - v.startAt).toBe(240);
    expect(seat(m, 0).buildingGain).toEqual([0, 1030, 5150, 30900, 0]); // Gnome: buildings +3 %
    expect(seat(m, 1).buildingGain).toEqual([0, 1000, 5000, 30000, 0]);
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
    expect(mine(m, "alice", 3_240)).toBe(3_240); // 3 clicks of 1.08 gems (Sprite)
    expect(mine(m, "bob", 10_000)).toBe(10_000); // 10 clicks of 1 gem
    expect(seat(m, 0).stock).toBe(113_240);
    expect(seat(m, 1).stock).toBe(120_000);
    expect(seat(m, 0).clickGain).toBe(1_080);
    expect([seat(m, 0).minedAt, seat(m, 0).mineBank]).toEqual([now, 9_000]); // 1 s of 10 used
    expect(mine(m, "alice", 1_000_000)).toBe(29_160); // the 9 s left: 27 clicks of 1.08 gems
    expect(mine(m, "alice", 1_000)).toBe(0);

    M.upgrade(m, "alice", Upgrade.Pickaxe, now); // 50 gems
    let me = seat(m, 0);
    expect(me.stock).toBe(92_400);
    expect(me.upgrades).toEqual([1, 0]);
    expect(me.upgradeCost).toEqual([80_000, 300_000]);
    expect(me.clickGain).toBe(2_160);
    expect(me.clickGainAfter).toEqual([3_240, 2_268]);

    wait(5);
    expect(mine(m, "alice", 100_000)).toBe(32_400); // no more than clicking could mine
    expect(seat(m, 0).stock).toBe(129_800);

    hide(m, "alice");
    expect(() => M.upgrade(m, "alice", Upgrade.Pickaxe, now)).toThrow("a hidden player cannot spend");
    wait(5);
    expect(mine(m, "alice", 1_000)).toBe(1_000); // a hidden player can mine
    expect(() => M.upgrade(m, "alice", 2, now)).toThrow("unknown upgrade");

    wait(100); // the bank holds a minute at most
    expect(mine(m, "alice", 1_000_000)).toBe(388_800); // 60 s × 3 clicks × 2.16 gems
    me = seat(m, 0);
    expect(me.mineBank).toBe(0);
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

describe("attacks and defenses", () => {
  test("rats divert production", () => {
    const m = duel(Race.Sprite, Race.Dwarf); // both produce 1 g/s
    expect(seat(m, 0).ratsLoss).toEqual([0, 200]);

    attack(m, "alice", 1, AttackKind.Rats); // 40 + 15 s × 1 g/s = 55 gems
    expect(seat(m, 0).stock).toBe(45_000);
    expect(view(m).incoming![0]).toMatchObject({ id: 1, kind: 0, from: 0, to: 1, arriveAt: now + 16 });
    expect(() => attack(m, "alice", 1, AttackKind.Rats)).toThrow("this attack is cooling down");

    wait(16); // the rats arrive; the read applies them
    expect(seat(m, 0).rate).toBe(1_200);
    expect(seat(m, 1).rate).toBe(800);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "rats", from: 0, to: 1, amount: 200 }));
    expect(view(m).incoming).toEqual([]);

    wait(36); // the rats leave
    expect(seat(m, 0).stock).toBe(104_200); // 45 + 52 s × 1 + 36 s × 0.2
    expect(seat(m, 1).stock).toBe(144_800); // 100 + 52 s × 1 − 36 s × 0.2
  });

  test("a ferret stops the rats", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    attack(m, "alice", 1, AttackKind.Rats);
    M.buyDefense(m, "bob", 0, now); // bought during the travel
    expect(seat(m, 1).ferrets).toBe(1);
    wait(16);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "rats_blocked" }));
    expect(seat(m, 1).ferrets).toBe(0);
    expect([seat(m, 0).rate, seat(m, 1).rate]).toEqual([1_000, 1_000]);
  });

  test("a raid steals the unprotected stock, then a shield holds", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect(seat(m, 0).raidLoot).toEqual([0, 30_000]); // 25 % of bob's 120 gems at arrival

    attack(m, "alice", 1, AttackKind.Raid); // 60 + 25 s × 1 g/s = 85 gems
    wait(20);
    expect(seat(m, 1).stock).toBe(90_000);
    expect(seat(m, 0).stock).toBe(65_000); // 15 + 20 + 30
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 30_000 }));
    expect(m.events.length).toBe(1); // reads never write
    expect(m.seats[1]!.stock).toBe(100_000);

    m.seats[0]!.stock += 1_000_000 * MG;
    m.seats[0]!.cooldowns[1] = 0;
    attack(m, "alice", 1, AttackKind.Raid); // lands 20 s later, inside the 24 s shield
    wait(20);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_blocked", from: 0, to: 1 }));
    expect(seat(m, 1).stock).toBe(110_000); // 90 + 20 s × 1 g/s
  });

  test("the match counts what each player does, for the challenges", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    attack(m, "alice", 1, AttackKind.Raid);
    M.buyDefense(m, "bob", 0, now);
    m.seats[0]!.stock += 1_000 * MG;
    attack(m, "alice", 1, AttackKind.Rats);
    wait(20);
    M.resolveUntil(m, now);
    const stolen = m.seats[0]!.tally![M.Stat.Stolen]!; // the raid; the rats met the ferret
    expect(stolen).toBeGreaterThan(0);
    expect(m.seats[1]!.tally![M.Stat.Lost]).toBe(stolen);
    expect(m.seats[1]!.tally![M.Stat.Stopped]).toBe(1);
    mine(m, "bob", 5_000);
    expect(m.seats[1]!.tally![M.Stat.HandMined]).toBeGreaterThan(0);
  });

  test("rats count the gems they divert while they run; a Hunt cuts them short", () => {
    const m = duel(Race.Sprite, Race.Dwarf); // both produce 1 g/s
    attack(m, "alice", 1, AttackKind.Rats);
    wait(16 + 36); // they land, then run 36 s at 0.2 g/s
    M.resolveUntil(m, now);
    expect(m.seats[0]!.tally![M.Stat.Stolen]).toBe(7_200);
    expect(m.seats[1]!.tally![M.Stat.Lost]).toBeGreaterThan(0);

    const h = duel(Race.Sprite, Race.Dwarf);
    give(h, 1, 10_000);
    hire(h, "bob", Hero.FerretBreeder);
    attack(h, "alice", 1, AttackKind.Rats);
    wait(16 + 10);
    useHero(h, "bob", Hero.FerretBreeder); // after 10 s of rats
    wait(40);
    M.resolveUntil(h, now);
    expect(h.seats[0]!.tally![M.Stat.Stolen]).toBe(2_000);
  });

  test("hiding stops a raid; the shield after a raid is not counted as stopping one", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    m.seats[0]!.stock += 1_000_000 * MG;
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20); // it lands: a 24 s shield
    m.seats[0]!.cooldowns[1] = 0;
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20); // it lands in the shield
    M.resolveUntil(m, now);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_blocked" }));
    expect(m.seats[1]!.tally?.[M.Stat.Stopped] ?? 0).toBe(0);
    wait(5); // the shield is over
    m.seats[0]!.cooldowns[1] = 0;
    attack(m, "alice", 1, AttackKind.Raid); // lands in 20 s
    wait(10);
    hide(m, "bob");
    wait(11);
    M.resolveUntil(m, now);
    expect(m.seats[1]!.tally![M.Stat.Stopped]).toBe(1);
  });

  test("a strongbox protects the stock", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect([seat(m, 1).protection, seat(m, 1).protectionNext]).toEqual([0, 3_600]);
    build(m, "bob", Building.Strongbox); // 100 gems: none left
    attack(m, "alice", 1, AttackKind.Raid);
    wait(20);
    expect(seat(m, 1).stock).toBe(16_800); // 20 gems, 36 % protected: 25 % of 12.8 is 3.2
  });

  test("hiding blocks raids and spending", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    attack(m, "alice", 1, AttackKind.Raid); // lands at +20
    wait(10);
    hide(m, "bob"); // hidden from +10 to +26
    expect(() => build(m, "bob", Building.Prospector)).toThrow("a hidden player cannot spend");
    expect(() => hide(m, "bob")).toThrow("hide is cooling down");
    mine(m, "bob", 1_000); // mining is not spending
    wait(15);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid_blocked" }));
    wait(5);
    build(m, "bob", Building.Prospector);
  });

  test("attack guards", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    expect(() => attack(m, "alice", 0, AttackKind.Rats)).toThrow("attack an opponent");
    expect(() => attack(m, "alice", 5, AttackKind.Rats)).toThrow("unknown target");
    expect(() => attack(m, "alice", 1, 9)).toThrow("unknown attack kind");
    expect(() => M.buyDefense(m, "bob", 2, now)).toThrow("unknown defense");
    attack(m, "alice", 1, AttackKind.Rats);
    expect(() => attack(m, "alice", 1, AttackKind.CaveIn)).toThrow("not enough gems"); // 45 left, a cave-in costs 100
    expect(() => attack(m, "alice", 1, AttackKind.Raid)).toThrow("not enough gems"); // 45 left, a raid costs 85
    wait(225); // 15 s before the end, and a raid travels 20 s
    expect(() => attack(m, "alice", 1, AttackKind.Raid)).toThrow("the attack would arrive after the end");
  });
});

describe("cave-ins and traps", () => {
  test("a cave-in disables a copy of the most productive building", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 5_000);
    build(m, "bob", Building.Prospector);
    build(m, "bob", Building.MineShaft); // bob: 1 + 1 + 5 = 7 g/s
    give(m, 0, 1_000);
    expect(seat(m, 0).caveInLoss).toEqual([0, 5_000]); // a Mine Shaft
    attack(m, "alice", 1, AttackKind.CaveIn); // 80 + 20 s × 1 g/s
    expect(seat(m, 0).stock).toBe(900_000);
    expect(view(m).incoming![0]).toMatchObject({ kind: AttackKind.CaveIn, from: 0, to: 1, arriveAt: now + 24 });
    expect(() => attack(m, "alice", 1, AttackKind.CaveIn)).toThrow("this attack is cooling down");
    wait(24);
    expect(seat(m, 1).rate).toBe(2_000); // the Mine Shaft is down for 32 s
    expect(log(m).at(-1)).toMatchObject({ what: "cave_in", from: 0, to: 1, amount: 5_000 });
    expect(seat(m, 0).caveInLoss[1]).toBe(1_000); // the next would take the Prospector
    expect(seat(m, 1).effects).toEqual([{ start: now, end: now + 32, delta: -5_000, source: 1, building: Building.MineShaft }]);
    wait(32);
    expect(seat(m, 1).rate).toBe(7_000);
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
    attack(m, "alice", 1, AttackKind.CaveIn); // (80 + 20) × 1.25 for a Gnome
    expect(seat(m, 0).stock).toBe(875_000);
    wait(24);
    expect(log(m).at(-1)).toMatchObject({ what: "cave_in_empty", from: 0, to: 1, amount: 62_500 });
    expect(seat(m, 0).stock).toBe(961_500); // 875 + 24 s × 1 g/s + 62.5
  });

  test("traps stop a cave-in, and the sender pays the trapped player", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 1_000);
    give(m, 1, 1_000);
    build(m, "bob", Building.Prospector);
    expect(seat(m, 1).trapsCost).toBe(70_000); // 40 + 15 s × 2 g/s
    M.buyDefense(m, "bob", 1, now);
    expect(seat(m, 1).traps).toBe(1);
    attack(m, "alice", 1, AttackKind.CaveIn);
    wait(24);
    expect(log(m).at(-1)).toMatchObject({ what: "cave_in_trapped", from: 0, to: 1, amount: 100_000 }); // a Dwarf takes the whole cost
    expect(seat(m, 1).traps).toBe(0);
    expect(seat(m, 1).rate).toBe(2_000);

    const g = duel(Race.Sprite, Race.Goblin);
    give(g, 0, 1_000);
    M.buyDefense(g, "bob", 1, now);
    attack(g, "alice", 1, AttackKind.CaveIn);
    wait(24);
    expect(log(g).at(-1)).toMatchObject({ what: "cave_in_trapped", amount: 50_000 }); // half for the others
  });

  test("a Hunt drives out rats, not a cave-in", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 2_000);
    give(m, 1, 5_000);
    build(m, "bob", Building.MineShaft);
    hire(m, "bob", Hero.FerretBreeder);
    attack(m, "alice", 1, AttackKind.CaveIn);
    attack(m, "alice", 1, AttackKind.Rats);
    wait(24);
    expect(seat(m, 1).heroes[Hero.FerretBreeder]!.value).toBeGreaterThan(0);
    useHero(m, "bob", Hero.FerretBreeder);
    expect(seat(m, 1).effects.map((e) => e.building)).toEqual([Building.MineShaft]);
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
    hide(m, "alice"); // hiding would not help bob
    wait(35); // the troll leaves at 100 s
    expect(log(m).at(-1)).toMatchObject({ what: "troll_pillage", to: 1, amount: 30_000 }); // 15 % of bob's 200 gems
    expect(seat(m, 1).stock).toBe(170_000);
  });
});

describe("masked attacks", () => {
  test("the target does not know which attack comes, until it lands", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 1_000);
    give(m, 1, 400);
    // A raid, masked: the price of a masked cave-in (1.5 × 100) at launch, whatever the kind.
    M.attack(m, "alice", 1, AttackKind.Raid, now, true);
    expect(seat(m, 0).stock).toBe(850_000);
    const theirs = M.view(m, now, "bob").incoming![0]!;
    expect(theirs).toMatchObject({ kind: -1, masked: true, arriveAt: now + 24 }); // a cave-in's travel
    expect(M.view(m, now, "alice").incoming![0]!.kind).toBe(AttackKind.Raid);
    expect(M.view(m, now).incoming![0]!.kind).toBe(-1); // a reader without a session sees nothing either
    expect(seat(m, 0).attackReadyAt[AttackKind.Raid]).toBe(0); // nothing tells the kind
    expect(() => M.attack(m, "alice", 1, AttackKind.Rats, now, true)).toThrow("masked attacks are cooling down");
    wait(24);
    // Landed: the raid steals, and alice gets back 150 − 1.5 × 85 = 22.5 gems.
    expect(log(m).at(-1)).toMatchObject({ what: "raid", from: 0, to: 1 });
    expect(seat(m, 0).attackReadyAt[AttackKind.Raid]).toBe(now + 24);
    expect(M.view(m, now, "bob").incoming).toEqual([]);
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
    hide(m, "a2");
    expect(() => M.send(m, "a2", 0, 10_000, now)).toThrow("a hidden player cannot spend");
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
    const convoy = M.view(m, now, "b1").incoming![0]!;
    expect(convoy).toMatchObject({ kind: AttackKind.Convoy, from: 0, to: 1, gems: 460_000, arriveAt: now + 20 }); // everyone sees it
    expect(() => M.intercept(m, "a2", convoy.id, now)).toThrow("intercept the other team's convoys");
    M.intercept(m, "b1", convoy.id, now); // as much as a raid: 60 + 25 s × 1 g/s
    expect(seat(m, 2).stock).toBe(915_000);
    expect(M.view(m, now).incoming![0]).toMatchObject({ kind: AttackKind.Intercept, from: 2, to: 1, convoy: convoy.id, arriveAt: now + 10 }); // it lands first
    wait(10);
    expect(log(m).at(-1)).toMatchObject({ what: "intercept", from: 2, to: 1, amount: 230_000 }); // half of it
    wait(10);
    expect(log(m).at(-1)).toMatchObject({ what: "convoy", from: 0, to: 1, amount: 230_000 });

    // Launched too late, an interception cannot catch the convoy; Traps stop one that can.
    wait(14);
    M.send(m, "a1", 1, 100_000, now, true);
    const next = M.view(m, now).incoming![0]!.id;
    wait(10);
    expect(() => M.intercept(m, "b2", next, now)).toThrow("too late to catch this convoy");
    wait(14);
    M.send(m, "a1", 1, 100_000, now, true);
    const third = M.view(m, now).incoming![0]!.id;
    give(m, 1, 1_000);
    M.buyDefense(m, "a2", 1, now);
    M.intercept(m, "b2", third, now);
    wait(10);
    expect(log(m).at(-1)).toMatchObject({ what: "intercept_trapped", from: 3, to: 1 });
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
    attack(m, "alice", 1, AttackKind.Raid); // 140 − 85 = 55; lands at +60
    wait(10);
    surrender(m, "bob"); // bob leads with 150 gems, but gives up
    expect(view(m).status).toBe("ended");
    expect(view(m).forfeitTeam).toBe(1);
    expect(() => build(m, "alice", Building.Prospector)).toThrow("the match is not running");
    wait(30);
    settle(m);
    const v = view(m);
    expect(v.winner).toBe(0);
    expect(v.summary!.map((p) => p.score)).toEqual([65_000, 150_000]); // alice: 55 + 10 s × 1 g/s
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
    expect(me.milestone).toEqual([1, 1, 1, 1, 1]);
    expect(me.nextMilestone).toEqual([0, 10, 10, 10, 0]);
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

    hide(m, "alice");
    expect(() => levelUp(m, "alice", Hero.Foreman)).toThrow("a hidden player cannot spend");
    useHero(m, "alice", Hero.Sentinel); // an active is not spending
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
    expect(seat(m, 0).rate).toBe(6_440); // 3 clicks of 1.08 gems per second

    hire(m, "bob", Hero.Foreman);
    expect(() => useHero(m, "bob", Hero.Foreman)).toThrow("build something for the Foreman to boost");
  });

  test("Pack and the Rat Tamer", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 10_000);
    hire(m, "alice", Hero.RatTamer);
    expect(seat(m, 0).ratsLoss).toEqual([0, 300]); // 30 % with the Rat Tamer

    attack(m, "alice", 1, AttackKind.Rats); // 55 gems, and the Rats cool down
    useHero(m, "alice", Hero.RatTamer, 1); // free, whatever the cooldown
    expect(seat(m, 0).stock).toBe(9_795_000);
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
    expect(seat(m, 0).raidLoot).toEqual([0, 195_000]); // the Strongbox no longer counts
    expect(() => useHero(m, "alice", Hero.Pilferer)).toThrow("this hero is recharging");

    attack(m, "alice", 1, AttackKind.Raid);
    expect(seat(m, 0).wallwalk).toBe(false);
    wait(20);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 0, to: 1, amount: 195_000 }));
  });

  test("Return to Sender", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 0, 1_000);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.Sentinel);
    attack(m, "alice", 1, AttackKind.Raid); // 85 gems, lands in 20 s
    wait(10);
    useHero(m, "bob", Hero.Sentinel); // open for 12 s: the raid lands inside
    wait(10);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "returned", from: 0, to: 1 }));
    // The raid hits alice instead: 25 % of her 935 gems, for bob.
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "raid", from: 1, to: 0, amount: 233_750 }));
    expect(seat(m, 0).stock).toBe(701_250);
    expect(seat(m, 1).stock).toBe(10_103_750); // 10000 − 150 + 20 s + 233.75
  });

  test("Hunt and the Ferret Breeder", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.FerretBreeder);
    expect(seat(m, 1).ferretCost).toBe(20_000); // (30 + 10 s × 1 g/s) halved
    expect(() => useHero(m, "bob", Hero.FerretBreeder)).toThrow("there are no rats to hunt");

    attack(m, "alice", 1, AttackKind.Rats);
    wait(16);
    expect(seat(m, 1).rate).toBe(800);
    expect(seat(m, 1).heroes[Hero.FerretBreeder]!.value).toBe(200); // a Hunt would give back 0.2 g/s

    useHero(m, "bob", Hero.FerretBreeder);
    expect(log(m)).toContainEqual(expect.objectContaining({ what: "hunt", from: 1, to: 1, amount: 200 }));
    expect(seat(m, 1).rate).toBe(1_000);
    expect(seat(m, 0).rate).toBe(1_000); // alice no longer feeds on bob
  });

  test("the Sentinel shortens Hide", () => {
    const m = duel(Race.Sprite, Race.Dwarf);
    give(m, 1, 10_000);
    hire(m, "bob", Hero.Sentinel);
    hide(m, "bob");
    expect(seat(m, 1).hideReadyAt).toBe(now + 24); // 48 s halved
  });
});

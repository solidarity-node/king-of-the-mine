import { describe, expect, it } from "vitest";
import { AttackKind, BotLevel, Building, Hero, Race, Upgrade, type HeroView, type MatchView, type SeatView } from "@clickerwars/core";
import { decide } from "./brain.ts";

function hero(over: Partial<HeroView> = {}): HeroView {
  return {
    level: 0, readyAt: 0, until: 0, levelCost: 0, passive: 1_000, passiveNext: 1_500,
    duration: 15, durationNext: 18, cooldown: 90, cooldownNext: 90, value: 0, ...over,
  };
}

function heroes(over: Partial<Record<Hero, Partial<HeroView>>> = {}): HeroView[] {
  return [0, 1, 2, 3, 4, 5].map((h) => hero(over[h as Hero]));
}

function seat(over: Partial<SeatView>): SeatView {
  return {
    seat: 0, playerId: 1, name: "", team: 0, race: Race.Gnome, revealed: true, surrendered: false,
    stock: 100_000, produced: 0, rate: 1_000, nextChangeAt: 0,
    buildings: [1, 0, 0, 0, 0], nextCost: [0, 60_000, 400_000, 3_000_000, 100_000],
    milestone: [1, 1, 1, 1, 1], nextMilestone: [0, 10, 10, 10, 0],
    buildingGain: [0, 1_250, 6_250, 37_500, 0], protection: 0, protectionNext: 3_000,
    ratsLoss: [0, 0], raidLoot: [0, 0], caveInLoss: [0, 0], attackTravel: [20, 25, 30],
    clickGain: 1_000, clickGainAfter: [2_000, 1_100], minedAt: 997, mineBank: 0,
    upgrades: [0, 0], upgradeCost: [9e15, 9e15],
    attackCost: [55_000, 85_000, 140_000], attackReadyAt: [0, 0, 0], inFlight: 0,
    ferretCost: 40_000, ferrets: 0, trapsCost: 55_000, traps: 0, sendReadyAt: 0, maskedCost: 210_000, maskedReadyAt: 0,
    interceptCost: 85_000, interceptReadyAt: 0, interceptTravel: 10,
    hideUntil: 0, hideReadyAt: 0, raidShieldUntil: 0,
    effects: [], hireCost: 150_000, wallwalk: false, heroes: heroes(), heroLocks: [0, 0, 0, 0, 0, 0],
    ...over,
  };
}

function match(players: SeatView[], over: Partial<MatchView> = {}): MatchView {
  return {
    id: 1, format: 0, length: 0, status: "running", now: 1_000, createdAt: 0, lobbyDeadline: 0,
    startAt: 990, endAt: 1_290, ranked: false, forfeitTeam: -1,
    ratsDuration: 45, hideDuration: 20, raidShieldDuration: 30, caveInDuration: 32, sendFeeBP: 2_000, convoyFeeBP: 800, convoyTravel: 20,
    maxClicksPerSecond: 3, mineWindow: 60, mineGrace: 10,
    maxHeroes: 3, maxHeroLevel: 5,
    players, incoming: [], log: [], ...over,
  };
}

const enemy = (over: Partial<SeatView> = {}) => seat({ seat: 1, playerId: 2, team: 1, stock: 50_000, ...over });

describe("bot brain", () => {
  it("waits outside the match, and lets the server settle", () => {
    const me = seat({ minedAt: 1_290 });
    expect(decide(match([me, enemy()], { status: "lobby" }), me)).toEqual({ kind: "wait" });
    expect(decide(match([me, enemy()], { status: "ended", now: 1_301, emotes: [{ at: 1_295, seat: 0, emote: 0 }] }), me)).toEqual({ kind: "wait" });
  });

  it("saves the gems it mined every few seconds, and once time is up", () => {
    const me = seat({ minedAt: 990 });
    expect(decide(match([me, enemy()], { now: 993 }), me)).not.toMatchObject({ kind: "mine" }); // 3 s of mining
    expect(decide(match([me, enemy()], { now: 1_000 }), me)).toEqual({ kind: "mine", gems: 30_000 }); // 10 s × 3 × 1 gem
    expect(decide(match([seat({ minedAt: 900 }), enemy()], { now: 1_200 }), seat({ minedAt: 900 }))).toEqual({ kind: "mine", gems: 180_000 }); // a minute at most
    const banked = seat({ minedAt: 1_000, mineBank: 40_000 }); // 40 s in hand, plus 10 s since
    expect(decide(match([banked, enemy()], { now: 1_010 }), banked)).toEqual({ kind: "mine", gems: 150_000 });
    const late = seat({ minedAt: 1_287 });
    expect(decide(match([late, enemy()], { now: 1_289 }), late)).not.toMatchObject({ kind: "mine" }); // 2 s: not yet
    // Time is up (end 1290): the last 3 s of clicking, saved during the grace.
    expect(decide(match([late, enemy()], { status: "ended", now: 1_293 }), late)).toEqual({ kind: "mine", gems: 9_000 });
    const saved = seat({ minedAt: 1_290 });
    expect(decide(match([saved, enemy()], { status: "ended", now: 1_295 }), saved)).toEqual({ kind: "emote", emote: 0 }); // "Good game!"
    const said = match([saved, enemy()], { status: "ended", now: 1_296, emotes: [{ at: 1_295, seat: 0, emote: 0 }] });
    expect(decide(said, saved)).toEqual({ kind: "wait" });
  });

  it("buys a click upgrade when it beats the buildings", () => {
    // A Pickaxe: +1 gem per click, at 3 clicks per second = +3 gems per second for 50.
    const me = seat({ upgradeCost: [50_000, 300_000] });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "upgrade", upgrade: Upgrade.Pickaxe });
  });

  it("builds what pays back before the end", () => {
    const me = seat({});
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "build", building: Building.Prospector });
  });

  it("does not build what cannot pay back in time", () => {
    // 60 gems for 1.25 per second: 48 s to pay back, ×1.3 = 62 s, more than the 50 s left.
    const me = seat({});
    expect(decide(match([me, enemy()], { endAt: 1_050 }), me)).toEqual({ kind: "wait" });
  });

  it("hides from a raid it can cover", () => {
    const me = seat({ stock: 400_000 });
    const raider = enemy({ raidLoot: [100_000, 0] }); // the realm's estimate of what it would steal
    const raid = { id: 1, kind: AttackKind.Raid, masked: false, from: 1, to: 0, launchedAt: 990, arriveAt: 1_015 };
    expect(decide(match([me, raider], { incoming: [raid] }), me)).toEqual({ kind: "hide" });
    const late = { ...raid, arriveAt: 1_025 }; // beyond the 20 s of hiding
    expect(decide(match([me, raider], { incoming: [late] }), me)).not.toEqual({ kind: "hide" });
    const small = enemy({ raidLoot: [5_000, 0] }); // not worth giving up buying
    expect(decide(match([me, small], { incoming: [raid] }), me)).not.toEqual({ kind: "hide" });
  });

  it("buys a ferret against rats worth it", () => {
    const me = seat({ rate: 10_000, stock: 100_000 });
    const ratter = enemy({ ratsLoss: [2_000, 0] }); // its rats would take 2 gems/s × 45 s > 40 gems
    const rats = { id: 1, kind: AttackKind.Rats, masked: false, from: 1, to: 0, launchedAt: 990, arriveAt: 1_010 };
    expect(decide(match([me, ratter], { incoming: [rats] }), me)).toEqual({ kind: "ferret" });
  });

  it("hires the heroes of its race's plan, in order", () => {
    const me = seat({ race: Race.Goblin, stock: 200_000, nextCost: [0, 0, 0, 0, 0] });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "hire", hero: Hero.Foreman });
    const second = seat({
      race: Race.Goblin, stock: 800_000, hireCost: 600_000, nextCost: [0, 0, 0, 0, 0],
      heroes: heroes({ [Hero.Foreman]: { level: 1, readyAt: 2_000 } }),
    });
    expect(decide(match([second, enemy()]), second)).toEqual({ kind: "hire", hero: Hero.Engineer });
    const poor = seat({ race: Race.Goblin, stock: 160_000, nextCost: [0, 0, 0, 0, 0] }); // under 1.2 × 150
    expect(decide(match([poor, enemy()]), poor)).toEqual({ kind: "wait" });
  });

  it("fires Overtime as soon as it adds production, even hidden", () => {
    const me = seat({ hideUntil: 1_010, heroes: heroes({ [Hero.Foreman]: { level: 1, value: 2_200 } }) });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "useHero", hero: Hero.Foreman, target: -1 });
    const recharging = seat({ heroes: heroes({ [Hero.Foreman]: { level: 1, value: 2_200, readyAt: 1_050 } }) });
    expect(decide(match([recharging, enemy()]), recharging)).not.toMatchObject({ kind: "useHero" });
  });

  it("sends a free pack of rats at an enemy without a ferret", () => {
    const me = seat({ ratsLoss: [0, 300], heroes: heroes({ [Hero.RatTamer]: { level: 1 } }) });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "useHero", hero: Hero.RatTamer, target: 1 });
    expect(decide(match([me, enemy({ ferrets: 1 })]), me)).not.toMatchObject({ kind: "useHero" });
  });

  it("sends an attack back with the Sentinel rather than hiding", () => {
    const me = seat({ stock: 400_000, heroes: heroes({ [Hero.Sentinel]: { level: 1, duration: 15 } }) });
    const raider = enemy({ raidLoot: [100_000, 0] });
    const raid = { id: 1, kind: AttackKind.Raid, masked: false, from: 1, to: 0, launchedAt: 990, arriveAt: 1_010 };
    expect(decide(match([me, raider], { incoming: [raid] }), me)).toEqual({ kind: "useHero", hero: Hero.Sentinel, target: -1 });
    const far = { ...raid, arriveAt: 1_020 }; // beyond the 15 s window: wait, or hide
    expect(decide(match([me, raider], { incoming: [far] }), me)).not.toMatchObject({ kind: "useHero" });
  });

  it("hunts the rats in its mine", () => {
    const me = seat({ heroes: heroes({ [Hero.FerretBreeder]: { level: 1, value: 200 } }) });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "useHero", hero: Hero.FerretBreeder, target: -1 });
  });

  it("raids a rich, unprotected enemy", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    const rich = enemy({ stock: 2_000_000 });
    expect(decide(match([me, rich]), me)).toEqual({ kind: "attack", target: 1, attack: AttackKind.Raid, masked: false });
  });

  it("does not raid a hidden enemy", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    const hidden = enemy({ stock: 2_000_000, hideUntil: 1_100 });
    expect(decide(match([me, hidden]), me)).not.toMatchObject({ kind: "attack", attack: AttackKind.Raid });
  });

  it("caves in a big mine without traps", () => {
    // A Crystal Forge down for 32 s: 30 gems/s × 32 s = 960 gems denied, for 140.
    const me = seat({ stock: 200_000, nextCost: [0, 0, 0, 0, 0], caveInLoss: [0, 30_000] });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "attack", target: 1, attack: AttackKind.CaveIn });
    expect(decide(match([me, enemy({ traps: 1 })]), me)).not.toMatchObject({ attack: AttackKind.CaveIn });
    const small = seat({ stock: 200_000, nextCost: [0, 0, 0, 0, 0], caveInLoss: [0, 1_000] }); // 32 gems for 140: no
    expect(decide(match([small, enemy()]), small)).not.toMatchObject({ attack: AttackKind.CaveIn });
  });

  it("sets traps against a cave-in worth it", () => {
    const me = seat({ stock: 100_000 });
    const digger = enemy({ caveInLoss: [5_000, 0] }); // 5 gems/s × 32 s = 160 gems, more than the 55 of the traps
    const cave = { id: 1, kind: AttackKind.CaveIn, masked: false, from: 1, to: 0, launchedAt: 990, arriveAt: 1_014 };
    expect(decide(match([me, digger], { incoming: [cave] }), me)).toEqual({ kind: "traps" });
    expect(decide(match([seat({ stock: 100_000, traps: 1 }), digger], { incoming: [cave] }), seat({ stock: 100_000, traps: 1 }))).not.toEqual({ kind: "traps" });
  });

  it("moves its hoard to a teammate before a raid it cannot hide from", () => {
    const me = seat({ stock: 400_000, hideReadyAt: 1_100, nextCost: [0, 0, 0, 0, 0] });
    const mate = seat({ seat: 1, playerId: 2, team: 0 });
    const raider = enemy({ seat: 2, playerId: 3, raidLoot: [60_000, 0, 0] });
    const raid = { id: 1, kind: AttackKind.Raid, masked: false, from: 2, to: 0, launchedAt: 990, arriveAt: 1_015 };
    expect(decide(match([me, mate, raider], { format: 1, incoming: [raid] }), me)).toEqual({ kind: "send", to: 1, gems: 240_000 });
    const cooling = { ...me, sendReadyAt: 1_050 };
    expect(decide(match([cooling, mate, raider], { format: 1, incoming: [raid] }), cooling)).not.toMatchObject({ kind: "send" });
  });

  it("plays softer at the easy level", () => {
    const me = seat({ minedAt: 990 });
    expect(decide(match([me, enemy()], { now: 1_000 }), me, BotLevel.Easy)).toEqual({ kind: "mine", gems: 13_000 }); // 45 % of 30 gems
    const raider = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    expect(decide(match([raider, enemy({ stock: 2_000_000 })]), raider, BotLevel.Easy)).not.toMatchObject({ kind: "attack" }); // calm for a minute
    expect(decide(match([raider, enemy({ stock: 2_000_000 })]), raider, BotLevel.Hard)).toMatchObject({ kind: "attack" });
  });

  it("intercepts a big convoy of the other team", () => {
    const me = seat({ seat: 2, team: 1, stock: 300_000, nextCost: [0, 0, 0, 0, 0] });
    const giver = seat({ seat: 0, playerId: 1, team: 0 });
    const taker = seat({ seat: 1, playerId: 2, team: 0 });
    const convoy = { id: 7, kind: AttackKind.Convoy, masked: false, from: 0, to: 1, launchedAt: 995, arriveAt: 1_015, gems: 400_000 };
    expect(decide(match([giver, taker, me], { format: 1, incoming: [convoy] }), me)).toEqual({ kind: "intercept", convoy: 7 });
    const late = { ...convoy, arriveAt: 1_008 }; // the interception travels 10 s
    expect(decide(match([giver, taker, me], { format: 1, incoming: [late] }), me)).not.toMatchObject({ kind: "intercept" });
  });

  it("hits the troll with part of its taps", () => {
    const me = seat({ minedAt: 990 });
    const troll = { at: 995, until: 1_035, hp: 90, maxHp: 90, chest: 160_000, damage: [0, 0], over: false };
    const moves = [1_000, 1_001, 1_002, 1_003, 1_004, 1_005, 1_006, 1_007].map((now) => decide(match([me, enemy()], { now, trolls: [troll] }), me).kind);
    expect(moves).toContain("troll");
    expect(moves).toContain("mine");
  });

  it("never attacks a teammate", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0] });
    const mate = seat({ seat: 1, playerId: 2, team: 0, stock: 5_000_000 });
    expect(decide(match([me, mate]), me)).toEqual({ kind: "wait" });
  });
});

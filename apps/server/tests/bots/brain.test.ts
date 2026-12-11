import { describe, expect, it } from "vitest";
import {
  AttackKind,
  BotLevel,
  Building,
  Fork,
  Goal,
  Hero,
  Length,
  OpenHeroes,
  Race,
  Upgrade,
  neutralRules,
  type HeroView,
  type IntrusionView,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import { decide, remember, type BotMemory } from "../../src/bots/brain.ts";

function hero(over: Partial<HeroView> = {}): HeroView {
  return {
    level: 0,
    readyAt: 0,
    until: 0,
    blockedUntil: 0,
    levelCost: 0,
    passive: 1_000,
    passiveNext: 1_500,
    duration: 15,
    durationNext: 18,
    cooldown: 90,
    cooldownNext: 90,
    value: 0,
    ...over,
  };
}

function heroes(over: Partial<Record<Hero, Partial<HeroView>>> = {}): HeroView[] {
  return [0, 1, 2, 3, 4, 5].map((which) => hero(over[which as Hero]));
}

function seat(over: Partial<SeatView>): SeatView {
  return {
    seat: 0,
    playerId: 1,
    name: "",
    team: 0,
    race: Race.Gnome,
    revealed: true,
    surrendered: false,
    stock: 100_000,
    produced: 0,
    rate: 1_000,
    nextChangeAt: 0,
    buildings: [1, 0, 0, 0, 0],
    nextCost: [0, 60_000, 400_000, 3_000_000, 100_000],
    milestone: [1, 1, 1, 1, 1],
    nextMilestone: [0, 10, 10, 10, 0],
    buildingGain: [0, 1_250, 6_250, 37_500, 0],
    protection: 0,
    protectionNext: 3_000,
    ratsLoss: [0, 0],
    raidLoot: [0, 0],
    caveInLoss: [0, 0],
    attackTravel: [20, 25, 30],
    tapGain: 1_000,
    tapGainAfter: [2_000, 1_100],
    minedAt: 997,
    mineBank: 0,
    mineBankTaps: 0,
    mined: 0,
    upgrades: [0, 0],
    upgradeCost: [9e15, 9e15],
    attackCost: [55_000, 85_000, 140_000],
    attackReadyAt: [0, 0, 0],
    inFlight: 0,
    sendReadyAt: 0,
    trapCost: 60_000,
    trapReadyAt: 0,
    trapTravel: 16,
    trapTaps: [],
    trapLoss: [],
    paths: [0, 0, 0],
    forkOpen: [false, false, false],
    pathGain: [
      [0, 0],
      [0, 0],
      [0, 0],
    ],
    interceptCost: 85_000,
    interceptReadyAt: 0,
    interceptTravel: 10,
    decoyCost: 0,
    decoyReadyAt: 0,
    workshop: false,
    crafts: [0, 0, 0, 0],
    craftCost: [0, 0, 0, 0],
    craftGain: [0, 0, 0, 0],
    protectionReinforced: 0,
    boosts: [0, 1, 2].map(() => ({ cost: 0, readyAt: 0, until: 0, blockedUntil: 0, lasts: 15, cooldown: 60 })),
    boostGain: [0, 0, 0],
    quakeCost: 0,
    quakeReadyAt: 0,
    quakeTravel: 0,
    quakeLasts: 20,
    quakeLoss: [0, 0],
    tapPower: 10_000,
    thievesRun: 8,
    raidShieldUntil: 0,
    effects: [],
    hireCost: 150_000,
    wallwalk: false,
    heroes: heroes(),
    heroLocks: [0, 0, 0, 0, 0, 0],
    ...over,
  };
}

function match(players: SeatView[], over: Partial<MatchView> = {}): MatchView {
  return {
    id: 1,
    format: 0,
    length: 0,
    status: "running",
    now: 1_000,
    createdAt: 0,
    lobbyDeadline: 0,
    startAt: 990,
    endAt: 1_290,
    ranked: false,
    surrenderTeam: -1,
    ratsDuration: 45,
    finalRushSeconds: 30,
    chaseShareBP: 10_000,
    trapSettings: [
      { cutBP: 5_000, lasts: 20, tapsBP: 5_000 },
      { cutBP: 2_500, lasts: 40, tapsBP: 10_000 },
      { cutBP: 1_250, lasts: 80, tapsBP: 15_000 },
    ],
    raidShieldDuration: 30,
    caveInDuration: 32,
    sendFeeBP: 2_000,
    minSend: 1_000,
    interceptShareBP: 5_000,
    trollLootBP: 1_500,
    craftMineBP: 15_000,
    workshopLengths: [Length.Medium, Length.Long],
    milestoneBP: 20_000,
    overtimeBP: 20_000,
    gemFeverBP: 20_000,
    overdriveBP: 20_000,
    caveInRefundBP: 5_000,
    maxInFlight: 2,
    intruders: [6, 5, 4, 0, 0, 1, 4],
    convoyFeeBP: 800,
    convoyTravel: 20,
    maxTapsPerSecond: 3,
    mineWindow: 60,
    mineGrace: 10,
    maxHeroes: 3,
    maxHeroLevel: 5,
    maxGuardPosts: 3,
    guardTapEvery: 1,
    guardTapBP: 20_000,
    maxMoves: 16,
    players,
    incoming: [],
    intrusions: [],
    log: [],
    ...over,
  };
}

/** An attack that landed in seat 0's mine, by default six rats of 3 taps eating 0.1 gem/s each. */
function intrusion(over: Partial<IntrusionView> = {}): IntrusionView {
  return {
    id: 3,
    kind: AttackKind.Rats,
    from: 1,
    to: 0,
    landedAt: 995,
    until: 1_031,
    health: [30_000, 30_000, 30_000, 30_000, 30_000, 30_000],
    maxHealth: 30_000,
    chasedAt: [0, 0, 0, 0, 0, 0],
    share: [100, 100, 100, 100, 100, 100],
    overAt: 0,
    taken: 0,
    potential: 0,
    urgency: 0,
    ...over,
  };
}

const enemy = (over: Partial<SeatView> = {}) => seat({ seat: 1, playerId: 2, team: 1, stock: 50_000, ...over });

describe("bot brain", () => {
  it("waits outside the match, and lets the server settle", () => {
    const me = seat({ minedAt: 1_290 });
    expect(decide(match([me, enemy()], { status: "lobby" }), me)).toEqual({ kind: "wait" });
    expect(
      decide(match([me, enemy()], { status: "ended", now: 1_301, emotes: [{ at: 1_295, seat: 0, emote: 0 }] }), me),
    ).toEqual({ kind: "wait" });
  });

  it("saves the gems it mined every few seconds, and once time is up", () => {
    const me = seat({ minedAt: 990 });
    expect(decide(match([me, enemy()], { now: 993 }), me)).not.toMatchObject({ kind: "mine" }); // 3 s of mining
    expect(decide(match([me, enemy()], { now: 1_000 }), me)).toEqual({ kind: "mine", gems: 30_000 }); // 10 s × 3 × 1 gem
    expect(decide(match([seat({ minedAt: 900 }), enemy()], { now: 1_200 }), seat({ minedAt: 900 }))).toEqual({
      kind: "mine",
      gems: 180_000,
    }); // a minute at most
    const banked = seat({ minedAt: 1_000, mineBank: 40_000 }); // 40 s in hand, plus 10 s since
    expect(decide(match([banked, enemy()], { now: 1_010, startAt: 900 }), banked)).toEqual({
      kind: "mine",
      gems: 150_000,
    });
    const late = seat({ minedAt: 1_287 });
    expect(decide(match([late, enemy()], { now: 1_289 }), late)).not.toMatchObject({ kind: "mine" }); // 2 s: not yet
    // Time is up (end 1290): the last 3 s of tapping, saved during the grace.
    expect(decide(match([late, enemy()], { status: "ended", now: 1_293 }), late)).toEqual({
      kind: "mine",
      gems: 9_000,
    });
    const saved = seat({ minedAt: 1_290 });
    expect(decide(match([saved, enemy()], { status: "ended", now: 1_295 }), saved)).toEqual({
      kind: "emote",
      emote: 0,
    }); // "Good game!"
    const said = match([saved, enemy()], { status: "ended", now: 1_296, emotes: [{ at: 1_295, seat: 0, emote: 0 }] });
    expect(decide(said, saved)).toEqual({ kind: "wait" });
  });

  it("taps at its pace: it gives the taps made since it last gave some, and leaves the rest in its bank", () => {
    const memory: BotMemory = { tappedAt: 1_000 };
    const me = seat({ minedAt: 1_000, mineBank: 30_000 }); // 30 s in hand, 40 s ten seconds later
    // Normal taps 42 % of the limit: 10 s are 4.2 s of the limit, 12.6 taps of 1 gem.
    expect(decide(match([me, enemy()], { now: 1_010 }), me, BotLevel.Normal, undefined, memory)).toEqual({
      kind: "mine",
      gems: 12_000,
    });
    expect(decide(match([me, enemy()], { now: 1_003 }), me, BotLevel.Normal, undefined, memory)).not.toMatchObject({
      kind: "mine",
    }); // 3 s since: not yet
    remember(memory, { kind: "build", building: Building.Prospector }, 1_012);
    expect(memory.tappedAt).toBe(1_000); // a building spends no taps
    remember(memory, { kind: "mine", gems: 12_000 }, 1_010);
    expect(memory.tappedAt).toBe(1_010);
  });

  it("looks at the shop now and then at Easy and Normal, every turn at Hard and in the story", () => {
    const build = { kind: "build", building: Building.Prospector };
    const at = (now: number, level: BotLevel, over: Partial<MatchView> = {}) => {
      const me = seat({ minedAt: now }); // nothing to save
      return decide(match([me, enemy()], { now, ...over }), me, level);
    };
    // The match started at 990: Normal looks for 3 s every 6 s, Easy every 12 s.
    expect(at(1_000, BotLevel.Normal)).toEqual({ kind: "wait" });
    expect(at(1_002, BotLevel.Normal)).toEqual(build);
    expect(at(1_000, BotLevel.Easy)).toEqual({ kind: "wait" });
    expect(at(1_002, BotLevel.Easy)).toEqual(build);
    expect(at(1_000, BotLevel.Hard)).toEqual(build);
    const story = { campaign: { level: 30 } as MatchView["campaign"] };
    expect(at(1_000, BotLevel.Normal, story)).toEqual(build);
  });

  it("buys a tap upgrade when it beats the buildings", () => {
    // A Pickaxe: +1 gem per tap, at 3 taps per second = +3 gems per second for 50.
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

  it("chases in the order the server ranked the intruders, with the taps it has", () => {
    const me = seat({ minedAt: 990 }); // 10 s of tapping in hand: 30 taps
    const thieves = intrusion({
      id: 4,
      kind: AttackKind.Raid,
      landedAt: 998,
      until: 1_006,
      health: [20_000, 20_000, 0, 20_000, 20_000],
      share: [5_000, 5_000, 5_000, 5_000, 5_000],
      urgency: 0,
    });
    const rats = intrusion({ urgency: 1 });
    // A Hard bot taps 18 a turn: 2 for each thief left, then the rats, 3 each, until the taps run out.
    expect(decide(match([me, enemy()], { intrusions: [rats, thieves] }), me)).toEqual({
      kind: "chase",
      hits: [
        { attack: 4, intruder: 0, hits: 2 },
        { attack: 4, intruder: 1, hits: 2 },
        { attack: 4, intruder: 3, hits: 2 },
        { attack: 4, intruder: 4, hits: 2 },
        { attack: 3, intruder: 0, hits: 3 },
        { attack: 3, intruder: 1, hits: 3 },
        { attack: 3, intruder: 2, hits: 3 },
        { attack: 3, intruder: 3, hits: 1 },
      ],
    });
    const empty = seat({ minedAt: 1_000 }); // nothing in hand: no taps to give
    expect(decide(match([empty, enemy()], { intrusions: [intrusion()] }), empty)).not.toMatchObject({ kind: "chase" });
  });

  it("notices intruders after a moment, and lets a rat eat when its taps cost more", () => {
    const me = seat({ minedAt: 990 });
    expect(decide(match([me, enemy()], { intrusions: [intrusion({ landedAt: 1_000 })] }), me)).not.toMatchObject({
      kind: "chase",
    });
    // 8 taps of 1 gem, for a rat that would take 0.01 gem/s for 3 more seconds.
    const cheap = intrusion({ until: 1_003, health: [80_000], share: [10] });
    expect(decide(match([me, enemy()], { intrusions: [cheap] }), me)).not.toMatchObject({ kind: "chase" });
    // The story simulator's player on a level about chasing taps it anyway.
    expect(decide(match([me, enemy()], { intrusions: [cheap] }), me, BotLevel.Hard, { chaseAll: true })).toMatchObject({
      kind: "chase",
    });
  });

  it("leaves the crystal and the chase alone where a story level closes them", () => {
    const open = { open: 0, attacks: 0, tap: true, chase: true };
    const me = seat({ minedAt: 990, allowed: open });
    expect(decide(match([me, enemy()]), me)).toMatchObject({ kind: "mine" });
    const noTap = seat({ minedAt: 990, allowed: { ...open, tap: false } });
    expect(decide(match([noTap, enemy()]), noTap)).not.toMatchObject({ kind: "mine" });
    const rats = intrusion({ landedAt: 980 });
    expect(decide(match([me, enemy()], { intrusions: [rats] }), me)).toMatchObject({ kind: "chase" });
    const noChase = seat({ minedAt: 990, allowed: { ...open, chase: false } });
    expect(decide(match([noChase, enemy()], { intrusions: [rats] }), noChase)).not.toMatchObject({ kind: "chase" });
  });

  it("clears rocks only when it can free the building in time", () => {
    const me = seat({ minedAt: 990 });
    const rocks = intrusion({
      kind: AttackKind.CaveIn,
      until: 1_027,
      health: [30_000, 30_000, 30_000, 30_000],
      share: [0, 0, 0, 0],
      building: Building.MineShaft,
      loss: 5_000,
    });
    expect(decide(match([me, enemy()], { intrusions: [rocks] }), me)).toEqual({
      kind: "chase",
      hits: [
        { attack: 3, intruder: 0, hits: 3 },
        { attack: 3, intruder: 1, hits: 3 },
        { attack: 3, intruder: 2, hits: 3 },
        { attack: 3, intruder: 3, hits: 3 },
      ],
    });
    const soon = { ...rocks, until: 1_002, loss: 1_000 }; // 12 taps to win back 2 gems at most
    expect(decide(match([me, enemy()], { intrusions: [soon] }), me)).not.toMatchObject({ kind: "chase" });
  });

  it("hires the heroes of its race's plan, in order", () => {
    const me = seat({ race: Race.Goblin, stock: 200_000, nextCost: [0, 0, 0, 0, 0] });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "hire", hero: Hero.Foreman });
    const second = seat({
      race: Race.Goblin,
      stock: 800_000,
      hireCost: 600_000,
      nextCost: [0, 0, 0, 0, 0],
      heroes: heroes({ [Hero.Foreman]: { level: 1, readyAt: 2_000 } }),
    });
    expect(decide(match([second, enemy()]), second)).toEqual({ kind: "hire", hero: Hero.Engineer });
    const poor = seat({ race: Race.Goblin, stock: 160_000, nextCost: [0, 0, 0, 0, 0] }); // under 1.2 × 150
    expect(decide(match([poor, enemy()]), poor)).toEqual({ kind: "wait" });
    // In a story level about hiring a hero, the bot hires none: the player's hero wins it.
    const story = seat({
      race: Race.Goblin,
      stock: 200_000,
      nextCost: [0, 0, 0, 0, 0],
      allowed: { open: OpenHeroes, attacks: 1 << AttackKind.Rats, tap: true, chase: true },
    });
    const campaign = {
      level: 6,
      name: "Hired Help",
      goal: Goal.WinWithHero,
      target: 0,
      botAttacks: 1,
      value: 0,
      reached: false,
      stars: [1, 2, 3] as [number, number, number],
      rules: neutralRules(0),
    };
    expect(decide(match([story, enemy()], { campaign }), story, BotLevel.Easy)).not.toMatchObject({ kind: "hire" });
  });

  it("fires Overtime as soon as it adds production", () => {
    const me = seat({ heroes: heroes({ [Hero.Foreman]: { level: 1, value: 2_200 } }) });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "useHero", hero: Hero.Foreman, target: -1 });
    const recharging = seat({ heroes: heroes({ [Hero.Foreman]: { level: 1, value: 2_200, readyAt: 1_050 } }) });
    expect(decide(match([recharging, enemy()]), recharging)).not.toMatchObject({ kind: "useHero" });
  });

  it("sends a free pack of rats at an enemy", () => {
    const me = seat({ ratsLoss: [0, 300], heroes: heroes({ [Hero.RatTamer]: { level: 1 } }) });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "useHero", hero: Hero.RatTamer, target: 1 });
    const none = seat({ heroes: heroes({ [Hero.RatTamer]: { level: 1 } }) }); // its rats would divert nothing
    expect(decide(match([none, enemy()]), none)).not.toMatchObject({ kind: "useHero" });
  });

  it("sends an attack back with the Sentinel", () => {
    const me = seat({ stock: 400_000, heroes: heroes({ [Hero.Sentinel]: { level: 1, duration: 15 } }) });
    const raider = enemy({ raidLoot: [100_000, 0] });
    const raid = { id: 1, kind: AttackKind.Raid, from: 1, to: 0, launchedAt: 990, arriveAt: 1_010 };
    expect(decide(match([me, raider], { incoming: [raid] }), me)).toEqual({
      kind: "useHero",
      hero: Hero.Sentinel,
      target: -1,
    });
    const far = { ...raid, arriveAt: 1_020 }; // beyond the 15 s window: wait
    expect(decide(match([me, raider], { incoming: [far] }), me)).not.toMatchObject({ kind: "useHero" });
  });

  it("hunts a crowd of rats and thieves in its mine", () => {
    const me = seat({ heroes: heroes({ [Hero.FerretBreeder]: { level: 1, value: 6 } }) });
    expect(decide(match([me, enemy()], { intrusions: [intrusion()] }), me)).toEqual({
      kind: "useHero",
      hero: Hero.FerretBreeder,
      target: -1,
    });
  });

  it("raids a rich, unprotected enemy", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    const rich = enemy({ stock: 2_000_000 });
    expect(decide(match([me, rich]), me)).toEqual({ kind: "attack", target: 1, attack: AttackKind.Raid });
  });

  it("does not raid when the thieves could not get away", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    const shielded = enemy({ stock: 2_000_000, raidShieldUntil: 1_100 }); // a raid would land inside the shield
    expect(decide(match([me, shielded]), me)).not.toMatchObject({ kind: "attack", attack: AttackKind.Raid });
    // It lands at 1025, and the thieves need 8 s: past the end at 1030.
    expect(decide(match([me, enemy({ stock: 2_000_000 })], { endAt: 1_030 }), me)).not.toMatchObject({
      kind: "attack",
      attack: AttackKind.Raid,
    });
  });

  it("stops attacking a player who chases everything", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    const past = intrusion({ from: 0, to: 1, overAt: 990, taken: 0, potential: 100_000 }); // its last attack took nothing
    expect(decide(match([me, enemy({ stock: 2_000_000 })], { intrusions: [past] }), me)).not.toMatchObject({
      kind: "attack",
    });
  });

  it("caves in a big mine", () => {
    // A Crystal Forge down for 32 s: 30 gems/s × 32 s = 960 gems denied, for 140.
    const me = seat({ stock: 200_000, nextCost: [0, 0, 0, 0, 0], caveInLoss: [0, 30_000] });
    expect(decide(match([me, enemy()]), me)).toEqual({ kind: "attack", target: 1, attack: AttackKind.CaveIn });
    const small = seat({ stock: 200_000, nextCost: [0, 0, 0, 0, 0], caveInLoss: [0, 1_000] }); // 32 gems for 140: no
    expect(decide(match([small, enemy()]), small)).not.toMatchObject({ attack: AttackKind.CaveIn });
  });

  it("moves its hoard to a teammate before a big raid", () => {
    const me = seat({ stock: 400_000, nextCost: [0, 0, 0, 0, 0] });
    const mate = seat({ seat: 1, playerId: 2, team: 0 });
    const raider = enemy({ seat: 2, playerId: 3, raidLoot: [60_000, 0, 0] });
    const raid = { id: 1, kind: AttackKind.Raid, from: 2, to: 0, launchedAt: 990, arriveAt: 1_015 };
    expect(decide(match([me, mate, raider], { format: 1, incoming: [raid] }), me)).toEqual({
      kind: "send",
      to: 1,
      gems: 240_000,
    });
    const cooling = { ...me, sendReadyAt: 1_050 };
    expect(decide(match([cooling, mate, raider], { format: 1, incoming: [raid] }), cooling)).not.toMatchObject({
      kind: "send",
    });
  });

  it("plays softer at the easy level", () => {
    const me = seat({ minedAt: 990 });
    expect(decide(match([me, enemy()], { now: 1_000 }), me, BotLevel.Easy)).toEqual({ kind: "mine", gems: 7_000 }); // 25 % of 30 gems
    const raider = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0], raidLoot: [0, 255_000] });
    expect(decide(match([raider, enemy({ stock: 2_000_000 })]), raider, BotLevel.Easy)).not.toMatchObject({
      kind: "attack",
    }); // calm for a minute
    expect(decide(match([raider, enemy({ stock: 2_000_000 })]), raider, BotLevel.Hard)).toMatchObject({
      kind: "attack",
    });
  });

  it("intercepts a big convoy of the other team", () => {
    const me = seat({ seat: 2, team: 1, stock: 300_000, nextCost: [0, 0, 0, 0, 0] });
    const giver = seat({ seat: 0, playerId: 1, team: 0 });
    const taker = seat({ seat: 1, playerId: 2, team: 0 });
    const convoy = {
      id: 7,
      kind: AttackKind.Convoy,
      from: 0,
      to: 1,
      launchedAt: 995,
      arriveAt: 1_015,
      gems: 400_000,
      interceptGems: 200_000,
    };
    expect(decide(match([giver, taker, me], { format: 1, incoming: [convoy] }), me)).toEqual({
      kind: "intercept",
      convoy: 7,
    });
    const late = { ...convoy, arriveAt: 1_008 }; // the interception travels 10 s
    expect(decide(match([giver, taker, me], { format: 1, incoming: [late] }), me)).not.toMatchObject({
      kind: "intercept",
    });
  });

  it("hits the troll with part of its taps", () => {
    const me = seat({ minedAt: 990 });
    const troll = { at: 995, until: 1_035, hp: 90, maxHp: 90, chest: 160_000, damage: [0, 0], over: false };
    const moves = [1_000, 1_001, 1_002, 1_003, 1_004, 1_005, 1_006, 1_007].map(
      (now) => decide(match([me, enemy()], { now, trolls: [troll] }), me).kind,
    );
    expect(moves).toContain("troll");
    expect(moves).toContain("mine");
  });

  it("in a story level about trolls, gives every tap to the troll, even an Easy bot of the first chapters", () => {
    const me = seat({ minedAt: 990 });
    const troll = { at: 995, until: 1_035, hp: 90, maxHp: 90, chest: 160_000, damage: [0, 0], over: false };
    const campaign = {
      level: 10,
      name: "Troll Toll",
      goal: Goal.Trolls,
      target: 2,
      botAttacks: 0,
      value: 0,
      reached: false,
      stars: [1, 2, 3] as [number, number, number],
      rules: neutralRules(0),
    };
    const moves = [1_000, 1_001, 1_002, 1_003, 1_004, 1_005, 1_006, 1_007].map(
      (now) => decide(match([me, enemy()], { now, trolls: [troll], campaign }), me, BotLevel.Easy).kind,
    );
    expect(moves).toContain("troll");
    expect(moves).not.toContain("mine");
  });

  it("sets a trap, the setting that would cost them most; an Easy bot sets none", () => {
    // What the server says each setting would cut from their 30 g/s.
    const me = seat({ stock: 200_000, nextCost: [0, 0, 0, 0, 0, 0], trapLoss: [[], [15_000, 7_500, 3_750]] });
    const rich = enemy({ rate: 30_000 });
    expect(decide(match([me, rich]), me)).toEqual({ kind: "attack", target: 1, attack: AttackKind.Trap, setting: 2 });
    expect(decide(match([me, rich]), me, BotLevel.Hard, { traps: false })).not.toMatchObject({ kind: "attack" });
    expect(decide(match([me, rich]), me, BotLevel.Easy, { calmFor: 0 })).not.toMatchObject({ attack: AttackKind.Trap });
  });

  it("takes a path at a fork reached, from what each path gives and the time left", () => {
    const fork = (which: number, gain: [number, number], over: Partial<SeatView> = {}) =>
      seat({
        forkOpen: [0, 1, 2].map((i) => i === which),
        pathGain: [0, 1, 2].map((i) => (i === which ? gain : [0, 0])),
        ...over,
      });
    // Deep Veins: +10 g/s for 290 s, against 90 gems off each of the ~10 Prospectors 20 g/s could buy.
    const veins = fork(Fork.Prospectors, [10_000, 90_000], { rate: 20_000, nextCost: [0, 600_000, 0, 0, 0, 0] });
    expect(decide(match([veins, enemy()]), veins)).toEqual({ kind: "path", fork: Fork.Prospectors, path: 1 });
    // Cheap Picks when Prospectors are a small part of the mining.
    const picks = fork(Fork.Prospectors, [1_000, 90_000], { rate: 60_000, nextCost: [0, 600_000, 0, 0, 0, 0] });
    expect(decide(match([picks, enemy()]), picks)).toEqual({ kind: "path", fork: Fork.Prospectors, path: 2 });
    // Sharp Instinct with time left; Final Rush near the end.
    const instinct = fork(Fork.Instinct, [1_000, 4_000]);
    expect(decide(match([instinct, enemy()]), instinct)).toEqual({ kind: "path", fork: Fork.Instinct, path: 1 });
    const late = fork(Fork.Instinct, [1_000, 4_000], { minedAt: 1_270 });
    expect(decide(match([late, enemy()], { now: 1_270 }), late)).toEqual({
      kind: "path",
      fork: Fork.Instinct,
      path: 2,
    });
    // The simulator can set the path.
    expect(decide(match([instinct, enemy()]), instinct, BotLevel.Hard, { paths: [0, 0, 2] })).toEqual({
      kind: "path",
      fork: Fork.Instinct,
      path: 2,
    });
  });

  it("in a story level, plays only what the level opens, and attacks as soon as it can pay", () => {
    const rats = seat({
      stock: 200_000,
      minedAt: 1_010,
      allowed: { open: 1 << Building.Prospector, attacks: 1 << AttackKind.Rats, tap: true, chase: true },
    });
    const campaign = {
      level: 5,
      name: "Squeak!",
      goal: Goal.Chase,
      target: 12,
      botAttacks: 1,
      value: 0,
      reached: false,
      stars: [1, 2, 3] as [number, number, number],
      rules: neutralRules(0),
    };
    const at = (now: number) => match([rats, enemy()], { now, campaign });
    expect(decide(at(1_000), rats, BotLevel.Easy)).not.toMatchObject({ kind: "attack" }); // 10 s in: calm for 15 s
    expect(decide(at(1_010), rats, BotLevel.Easy)).toEqual({ kind: "attack", target: 1, attack: AttackKind.Rats });
    // Nothing to send, and only Prospectors to build: no Mine Shaft, no Strongbox, no hero.
    const quiet = seat({
      stock: 9_000_000,
      minedAt: 1_010,
      buildingGain: [0, 1_250, 900_000, 0, 0],
      allowed: { open: 1 << Building.Prospector, attacks: 0, tap: true, chase: true },
    });
    expect(decide(match([quiet, enemy()], { now: 1_010 }), quiet, BotLevel.Hard)).toEqual({
      kind: "build",
      building: Building.Prospector,
    });
  });

  it("builds a Guard post after three attacks; an Easy bot builds none", () => {
    const me = seat({ stock: 200_000, nextCost: [0, 0, 0, 0, 0, 50_000], buildings: [1, 0, 0, 0, 0, 0] });
    const past = [1, 2, 3].map((id) => intrusion({ id, overAt: 990 }));
    expect(decide(match([me, enemy()], { intrusions: past }), me)).toEqual({
      kind: "build",
      building: Building.GuardPost,
    });
    expect(decide(match([me, enemy()], { intrusions: past.slice(0, 2) }), me)).not.toMatchObject({
      building: Building.GuardPost,
    });
    expect(decide(match([me, enemy()], { intrusions: past }), me, BotLevel.Easy)).not.toMatchObject({
      building: Building.GuardPost,
    });
  });

  it("never attacks a teammate", () => {
    const me = seat({ stock: 100_000, nextCost: [0, 0, 0, 0, 0] });
    const mate = seat({ seat: 1, playerId: 2, team: 0, stock: 5_000_000 });
    expect(decide(match([me, mate]), me)).toEqual({ kind: "wait" });
  });
});

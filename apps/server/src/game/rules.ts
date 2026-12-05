// The pure rules of King of the Mine: units, tables, costs and production. Ported
// from the Gno package p/nym-clickerwars042/rules/v1 when the matches moved
// from the chain to the server. It keeps no state.
//
// Units: gems are counted in milli-gems (MG) and production rates in
// milli-gems per second. Percentages are basis points (BP), where 10000 BP is
// 100 %. Times and durations are Unix seconds. Every computation is in
// integers, rounded towards zero as in Go, so the results are the ones the
// realm gave.

import { AttackKind, Boost, Building, Craft, Fork, Format, Hero, Length, Race, Upgrade, type HelpFacts } from "@clickerwars/core";

export const MG = 1000;
export const BP = 10000;

export const NumBuildings = 7;
export const NumUpgrades = 2;
export const NumHeroes = 6;
export const NumRaces = 4;
export const NumLengths = 3;
/**
 * The pace of a story level: an index into the tables of timings,
 * after the three lengths. Story levels were tuned one by one with the
 * timings of the 4-minute matches; they keep them since matches became 3 and
 * 6 minutes long (2 December), so that each level stays as hard.
 */
export const StoryPace = 3 as Length;
export const NumFormats = 2;

export const CaveIn = 2;

export class RuleError extends Error {}

const fail = (message: string): never => {
  throw new RuleError(`rules: ${message}`);
};

/** Integer division rounded towards zero, as in Go. */
export const div = (a: number, b: number): number => Math.trunc(a / b);

/** a × b / c, rounded towards zero, exact even when a × b is beyond what a double holds exactly. */
export function mulDiv(a: number, b: number, c: number): number {
  const p = a * b;
  if (Math.abs(p) < 2 ** 40) return Math.trunc(p / c);
  return Number((BigInt(Math.trunc(a)) * BigInt(Math.trunc(b))) / BigInt(c));
}

/** v × bp / BP without losing precision on any stock a match can reach. */
export function applyBP(v: number, bp: number): number {
  return div(v, BP) * bp + div((v % BP) * bp, BP);
}

export function seatsOf(f: Format): number {
  if (f === Format.Duel) return 2;
  if (f === Format.Teams) return 4;
  return fail("unknown format");
}

/**
 * The lengths a new match may have. 15 minutes stays in the rules (the
 * simulator and the tests play it), but no new match gets it while there are
 * few players: two lengths split the queue less than three.
 */
export const offeredLengths: readonly Length[] = [Length.Short, Length.Medium];

export function secondsOf(l: Length): number {
  // 3 and 5 minutes since 4 December (3 and 6 from 2 December, 4 and 8 before), at the developer's request.
  if (l === Length.Short) return 180;
  if (l === Length.Medium) return 300;
  if (l === Length.Long) return 900;
  return fail("unknown length");
}

// ── Tables ──

interface BuildingSpec {
  baseCost: number; // MG, price of the first copy
  growth: number; // BP, price multiplier per copy already owned
  rate: number; // MG per second, production of one copy
}

const buildingSpecs: BuildingSpec[] = [
  { baseCost: 0, growth: 0, rate: 1 * MG }, // Burrow
  { baseCost: 60 * MG, growth: 11500, rate: 1 * MG }, // Prospector
  { baseCost: 400 * MG, growth: 11500, rate: 5 * MG }, // Mine Shaft
  { baseCost: 3000 * MG, growth: 11500, rate: 30 * MG }, // Crystal Forge
  { baseCost: 100 * MG, growth: 15000, rate: 0 }, // Strongbox
  { baseCost: 0, growth: 0, rate: 0 }, // Guard post: priced on production, guardPostCost
  { baseCost: 8000 * MG, growth: 11500, rate: 100 * MG }, // Deep Drill: the workshop's mine, 5 minutes and more
];

/** The buildings that mine, in the order of their specs: the Burrow, Strongboxes and Guard posts mine nothing more. */
const mines = [Building.Prospector, Building.MineShaft, Building.CrystalForge, Building.DeepDrill];

/** Guard posts a player can build. */
export const MaxGuardPosts = 3;

/**
 * A Guard post's price follows its owner's production, as an attack's does:
 * a fixed price would weigh nothing once the mine has grown.
 */
const guardPostSpec: CostSpec = { base: 50 * MG, seconds: 15 };
const guardPostGrowthBP = 18000;

export function guardPostCost(owned: number, rate: number): number {
  if (owned < 0) fail("negative building count");
  if (owned >= MaxGuardPosts) return 0;
  let cost = priced(guardPostSpec, rate);
  for (let i = 0; i < owned; i++) cost = mulDiv(cost, guardPostGrowthBP, BP);
  return capCost(cost);
}
/** What a Guard post's tap takes from an intruder, once a second: two plain taps since the 6 taps a second (2 December), so it clears as fast as before. */
export const guardTapBP = 20000;

interface CostSpec {
  base: number; // MG
  seconds: number; // seconds of the buyer's production rate
}

// Lowered with the simulator on 30 November, when attacks became intruders
// that their target chases by tapping: 40 + 15 s, 60 + 25 s and
// 80 + 20 s of production before.
const attackCosts: Partial<Record<number, CostSpec>> = {
  [AttackKind.Rats]: { base: 30 * MG, seconds: 8 },
  [AttackKind.Raid]: { base: 40 * MG, seconds: 12 },
  [AttackKind.CaveIn]: { base: 40 * MG, seconds: 8 },
  [AttackKind.Intercept]: { base: 40 * MG, seconds: 12 }, // as a Raid
  [AttackKind.Trap]: { base: 20 * MG, seconds: 5 }, // 25 + 7 s until 2 December: no bot set one in 3 minutes
  [AttackKind.Quake]: { base: 60 * MG, seconds: 6 }, // the workshop's attack
};

/**
 * The settings of a trap: how much of the target's mining it cuts,
 * for how long at the reference scale (trapLengthBP), and its taps against the base. Left
 * alone, each takes the same; a strong one is quick to clear, a long one
 * thorny.
 */
const trapSettings = [
  // Since 2 December, the quick one cuts the most in all (12 s of mining, 10 and 8 for the others):
  // before, all three cut 10 s, and the Jaw trap, the quickest to clear, was never the right one.
  { cutBP: 6000, lasts: 20, tapsBP: 5000 }, // Jaw trap
  { cutBP: 2500, lasts: 40, tapsBP: 10000 }, // Glue trap
  { cutBP: 1000, lasts: 80, tapsBP: 15000 }, // Brambles
];
/** Traps last longer in longer matches, as the Rats do: ×0.75 in 3 minutes, ×1.5 in 6, ×2.5 in 15; ×1 in a story level (StoryPace). */
const trapLengthBP = [7500, 12500, 25000, 10000]; // ×1.25 in 5 minutes (×1.5 in 6)

export const NumTrapSettings = trapSettings.length;

export function trapSetting(setting: number, l: Length): { cutBP: number; lasts: number; tapsBP: number } {
  const k = trapSettings[setting] ?? fail("unknown trap setting");
  return { ...k, lasts: div(k.lasts * (trapLengthBP[l] ?? fail("unknown length")), BP) };
}

// Race modifiers, in BP.
const gnomeBuildingRateBP = 10300; // +3 % production from buildings, Burrow excluded
const gnomeAttackCostBP = 12500; // attacks cost 25 % more
const goblinRateBP = 10000; // total production unchanged
const dwarfStrongboxBP = 12000; // Strongboxes protect 20 % more
const dwarfTapBP = 13000; // taps on intruders count 30 % more (×1.5 until 2 December, when Golems won 58 to 60 % of their duels)
const spriteBuildingCostBP = 10700; // buildings cost 7 % more (8 % until 4 December)

const strongboxFirstBP = 3000;
const strongboxCapBP = 6000;
const strongboxDwarfCapBP = 7500;

/** Bounds every price, far beyond what any player can afford. */
export const MaxCost = 1_000_000_000 * MG;

// ── Timings ──

export interface Timings {
  lobby: number;
  countdown: number;
  travelRats: number;
  travelRaid: number;
  travelCaveIn: number;
  ratsDuration: number;
  caveInDuration: number;
  attackCooldown: number;
  raidShield: number;
  /** How long thieves take to carry a raid's loot to the bridge. */
  thievesRun: number;
  sendCooldown: number;
  travelConvoy: number;
}

// 3, 6 and 15 minutes since 2 December: the values of the 4 and 8-minute
// matches scaled to the new lengths (×0.75), so that a match keeps its
// rhythm; the thieves' run stays 8 s, the time to catch them.
const timings: Timings[] = [
  {
    lobby: 300, countdown: 10,
    travelRats: 12, travelRaid: 15, travelCaveIn: 18,
    ratsDuration: 27, caveInDuration: 24, attackCooldown: 18,
    raidShield: 18, thievesRun: 8, sendCooldown: 18, travelConvoy: 15,
  },
  {
    // 5 minutes since 4 December: the 6-minute values ×5/6.
    lobby: 300, countdown: 10,
    travelRats: 15, travelRaid: 20, travelCaveIn: 25,
    ratsDuration: 45, caveInDuration: 38, attackCooldown: 23,
    raidShield: 30, thievesRun: 8, sendCooldown: 30, travelConvoy: 20,
  },
  {
    lobby: 600, countdown: 10,
    travelRats: 30, travelRaid: 45, travelCaveIn: 60,
    ratsDuration: 90, caveInDuration: 75, attackCooldown: 45,
    raidShield: 75, thievesRun: 12, sendCooldown: 60, travelConvoy: 45,
  },
  {
    // StoryPace: the 4-minute match of before 2 December.
    lobby: 300, countdown: 10,
    travelRats: 16, travelRaid: 20, travelCaveIn: 24,
    ratsDuration: 36, caveInDuration: 32, attackCooldown: 24,
    raidShield: 24, thievesRun: 8, sendCooldown: 24, travelConvoy: 20,
  },
];

export function timingsFor(l: Length): Timings {
  return timings[l] ?? fail("unknown length");
}

// ── Milestones: ×2 at 10 copies, ×4 at 25, ×8 at 50 ──

const milestoneCounts = [10, 25, 50];
const hasMilestones = (b: Building) => b >= Building.Prospector && b <= Building.CrystalForge;

export function milestone(b: Building, n: number): number {
  if (n < 0) fail("negative building count");
  let m = 1;
  if (!hasMilestones(b)) return m;
  for (const c of milestoneCounts) if (n >= c) m *= 2;
  return m;
}

export function nextMilestone(b: Building, n: number): number {
  if (!hasMilestones(b)) return 0;
  for (const c of milestoneCounts) if (n < c) return c;
  return 0;
}

// ── Paths at milestones ──

/** The path a player took at each fork, by Fork: 0 before the pick, then 1 or 2. */
export type Paths = readonly number[];
export const NumForks = 3;
export const noPaths: Paths = [0, 0, 0];
/** Deep Veins (Prospectors, path 1): Prospectors mine 50 % more. */
const deepVeinsBP = 15000;
/** Cheap Picks (Prospectors, path 2): Prospectors and Mine Shafts cost 35 % less (15 % until 2 December, when Deep Veins beat it in 80 % of the duels). */
const cheapPicksBP = 6500;
/** Golden Pick (Pickaxe, path 1): half a gem more per tap, a Pickaxe level for free. */
const goldenPick = MG / 2;
/** Steady Hand (Pickaxe, path 2): taps mine 20 % more (15 % until 2 December). */
const steadyHandBP = 12000;
/** Sharp Instinct (Instinct, path 1): each Instinct level gives 3.75 % of the buildings' mining per tap, not 3 %. */
const sharpInstinctShareBP = 375;
/** Final Rush (Instinct, path 2): in the last FinalRushSeconds of the match, taps mine twice as much (+50 % for 20 s until 2 December, when Sharp Instinct beat it in 68 % of the duels). */
const finalRushBP = 20000;
export const FinalRushSeconds = 30;

/** Whether a player with these buildings and upgrades has reached fork f: 10 Prospectors (the first milestone), Pickaxe level 3, Instinct level 2. */
export function forkReached(f: Fork | number, buildings: readonly number[], upgrades: readonly number[]): boolean {
  if (f === Fork.Prospectors) return (buildings[Building.Prospector] ?? 0) >= milestoneCounts[0]!;
  if (f === Fork.Pickaxe) return (upgrades[Upgrade.Pickaxe] ?? 0) >= 3;
  if (f === Fork.Instinct) return (upgrades[Upgrade.Instinct] ?? 0) >= 2;
  return fail("unknown fork");
}

const took = (paths: Paths, f: Fork, path: number) => (paths[f] ?? 0) === path;

/** What n copies of building b produce, before the race's and the heroes' modifiers: milestones, Deep Veins and the workshop's crafts included. */
function output(b: number, n: number, paths: Paths, crafts: Crafts = noCrafts): number {
  let o = n * buildingSpecs[b]!.rate * milestone(b, n);
  if (b === Building.Prospector && took(paths, Fork.Prospectors, 1)) o = mulDiv(o, deepVeinsBP, BP);
  const c = craftOf[b];
  if (c !== undefined && (crafts[c] ?? 0) > 0) o = mulDiv(o, craftMineBP, BP);
  return o;
}

// ── Heroes ──

/** The level of each hero of a player, 0 for a hero not hired. */
export type Heroes = number[];

export const MaxHeroes = 3;
export const MaxHeroLevel = 5;

interface HeroSpec {
  passiveBase: number;
  passiveStep: number;
  duration: number; // seconds at level 1 at the reference scale (lengthScaleBP = BP); 0 for an instant active
  cooldown: number;
  /** How much longer the active lasts at each level, in BP: heroDurationStepBP unless set. */
  durationStep?: number;
  /** What its levels cost, in BP of heroLevelCost: BP unless set. */
  levelCostBP?: number;
  /** How long its active lasts by length (as lengthScaleBP), when it differs from its recharge's. */
  durationScaleBP?: number[];
}

const heroSpecs: HeroSpec[] = [
  // The economy heroes (4 December): their levels cost twice as much, their actives no longer last longer with the
  // levels, and their passives grow half as fast; in 6 minutes, at level 5, the Foreman won 81 % of his duels alone.
  // In 5 minutes their actives last as long as in 3, while they recharge as in 5.
  { passiveBase: 1000, passiveStep: 125, duration: 15, cooldown: 90, durationStep: 0, levelCostBP: 20000, durationScaleBP: [6000, 6000, 9000, 8000] }, // Foreman
  { passiveBase: 1000, passiveStep: 125, duration: 20, cooldown: 90, durationStep: 0, levelCostBP: 20000, durationScaleBP: [6000, 6000, 9000, 8000] }, // Engineer
  { passiveBase: 4000, passiveStep: 250, duration: 0, cooldown: 90 }, // Rat Tamer
  { passiveBase: 10000, passiveStep: 1000, duration: 0, cooldown: 120 }, // Pilferer
  { passiveBase: 3000, passiveStep: 500, duration: 15, cooldown: 160 }, // Sentinel: thieves run longer
  { passiveBase: 6000, passiveStep: 500, duration: 0, cooldown: 90 }, // Ferret Breeder: taps on intruders count more (+50 % until 4 December)
];

const hireCosts = [150 * MG, 600 * MG, 2400 * MG];
const heroDurationStepBP = 2000;
const heroCooldownStepBP = 1000;
/** Hero timings per length: ×0.6 in 3 minutes, ×0.9 in 6, ×1.5 in 15 (×0.8 and ×1.2 in 4 and 8 minutes before 2 December). */
const lengthScaleBP = [6000, 7500, 15000, 8000]; // the last one: StoryPace; ×0.75 in 5 minutes (×0.9 in 6)

export const heroCount = (h: Heroes) => h.filter((level) => level > 0).length;

export function hireCost(hired: number): number {
  if (hired < 0 || hired >= MaxHeroes) fail("no hero left to hire");
  return hireCosts[hired]!;
}

/** What the next level of a hero at `level` costs: 150, 300, 600 then 1,200 gems, whichever hero, whenever hired (2 December; before, the hiring order set it, up to 2,400 for the first level of a third hero). */
export function heroLevelCost(level: number, x?: Hero): number {
  if (level < 1 || level >= MaxHeroLevel) fail("no level to buy");
  const cost = hireCosts[0]! * 2 ** (level - 1);
  const k = x === undefined ? BP : ((heroSpecs[x] ?? fail("unknown hero")).levelCostBP ?? BP);
  return mulDiv(cost, k, BP);
}

export function heroPassive(x: Hero, level: number): number {
  const s = heroSpecs[x] ?? fail("unknown hero");
  if (level < 0 || level > MaxHeroLevel) fail("unknown hero level");
  if (level === 0) return 0;
  return s.passiveBase + (level - 1) * s.passiveStep;
}

function checkedHeroSpec(x: Hero, level: number, l: Length): HeroSpec {
  const s = heroSpecs[x] ?? fail("unknown hero");
  if (level < 1 || level > MaxHeroLevel) fail("unknown hero level");
  if (l < 0 || l >= lengthScaleBP.length) fail("unknown length");
  return s;
}

/** v × a × b, a and b in BP, rounded to the nearest unit. */
const scaled = (v: number, a: number, b: number) => div(v * a * b + (BP * BP) / 2, BP * BP);

export function heroDuration(x: Hero, level: number, l: Length): number {
  const s = checkedHeroSpec(x, level, l);
  if (s.duration === 0) return 0;
  return scaled(s.duration, (s.durationScaleBP ?? lengthScaleBP)[l]!, BP + (level - 1) * (s.durationStep ?? heroDurationStepBP));
}

export function heroCooldown(x: Hero, level: number, l: Length): number {
  const s = checkedHeroSpec(x, level, l);
  const step = s.duration === 0 ? heroCooldownStepBP : 0;
  return scaled(s.cooldown, lengthScaleBP[l]!, BP - (level - 1) * step);
}

// ── Intruders: an attack lands in the target's mine as intruders, chased by tapping ──

export interface IntruderSpec {
  /** How many intruders the attack brings. */
  count: number;
  /** Bounds on the taps each one takes, for a player whose taps count once. */
  minTaps: number;
  maxTaps: number;
}

/** By AttackKind: the Rats, the thieves of a raid, the rocks of a cave-in, the trap. */
const intruderSpecs: Partial<Record<number, IntruderSpec>> = {
  // Doubled on 2 December with the taps a second: the same seconds of tapping.
  [AttackKind.Rats]: { count: 6, minTaps: 4, maxTaps: 16 },
  [AttackKind.Raid]: { count: 5, minTaps: 4, maxTaps: 12 },
  [AttackKind.CaveIn]: { count: 4, minTaps: 6, maxTaps: 24 },
  [AttackKind.Trap]: { count: 1, minTaps: 6, maxTaps: 24 }, // then times its setting's taps
  [AttackKind.Quake]: { count: 4, minTaps: 6, maxTaps: 24 }, // tremors, each holding a quarter of the cut
};

export function intruderSpec(k: AttackKind | number): IntruderSpec {
  return intruderSpecs[k] ?? fail("unknown attack kind");
}

/**
 * Chasing a whole attack costs its target about this share of what the
 * attack cost, in taps not spent on the crystal: a dear attack brings tough
 * intruders, and a good Pickaxe makes them easier. At the same price as the
 * attack, chasing pays only while the intruders would take more: a choice.
 */
export const chaseShareBP = 10000;

/** The taps one intruder of an attack that cost `cost` takes, for a target whose click yields `targetClick`; a trap's setting then scales them. */
export function intruderTaps(k: AttackKind | number, cost: number, targetClick: number, tapsBP = BP): number {
  const spec = intruderSpec(k);
  const taps = div(applyBP(cost, chaseShareBP), Math.max(1, targetClick) * spec.count);
  const bounded = taps < spec.minTaps ? spec.minTaps : taps > spec.maxTaps ? spec.maxTaps : taps;
  return Math.max(1, div(bounded * tapsBP, BP));
}

/** What one tap of this player takes from an intruder, in BP of a tap: double for a Dwarf, more with the Ferret Breeder. */
export function tapPower(race: Race, heroes: Heroes): number {
  let p = race === Race.Dwarf ? dwarfTapBP : BP;
  const f = heroPassive(Hero.FerretBreeder, heroes[Hero.FerretBreeder] ?? 0);
  if (f > 0) p = applyBP(p, BP + f);
  return p;
}

/** How long thieves take to reach the bridge: faster when Goblins send them, longer against a Sentinel. */
export function thievesRun(l: Length, attacker: Race, defender: Heroes): number {
  let d = timingsFor(l).thievesRun;
  if (attacker === Race.Goblin) d = div(d * goblinThievesBP, BP);
  const s = heroPassive(Hero.Sentinel, defender[Hero.Sentinel] ?? 0);
  if (s > 0) d = div(d * (BP + s), BP);
  return d;
}

/** Splits `total` into `n` shares as equal as can be, the first ones taking the remainder. */
export function split(total: number, n: number): number[] {
  const each = div(total, n), rest = total - each * n;
  return Array.from({ length: n }, (_, i) => each + (i < rest ? 1 : 0));
}

// ── Production ──

/** Changes a player's production by Delta MG/s during [start, end). Frozen when it begins. */
export interface Effect {
  start: number;
  end: number;
  delta: number;
  /** The attack that caused it, 0 for a hero's active. */
  source: number;
  /** For a cave-in: the building it disabled one copy of. */
  building?: number;
  /** For Rats: which rat of the wave it is; chasing that rat ends it. */
  intruder?: number;
}

/**
 * A seat's multipliers in a story level, in BP: what its taps on the
 * crystal mine, the price of its buildings, what its buildings produce.
 * Neutral elsewhere.
 */
export interface SeatMods {
  tapBP: number;
  buildBP: number;
  prodBP: number;
}
export const noMods: SeatMods = { tapBP: BP, buildBP: BP, prodBP: BP };

/** A price, or a production, under a level's multiplier. */
export const modded = (v: number, bp: number) => (bp === BP ? v : mulDiv(v, bp, BP));

export function baseRate(race: Race, buildings: number[], heroes: Heroes, paths: Paths = noPaths, crafts: Crafts = noCrafts, prodBP = BP): number {
  let fromBuildings = 0;
  for (const b of mines) {
    const n = buildings[b] ?? 0;
    if (n < 0) fail("negative building count");
    fromBuildings += output(b, n, paths, crafts);
  }
  return rateFrom(race, modded(fromBuildings, prodBP), heroes);
}

/** The production of a player whose buildings produce fromBuildings MG/s before any modifier. */
function rateFrom(race: Race, fromBuildings: number, heroes: Heroes): number {
  if (race === Race.Gnome) fromBuildings = mulDiv(fromBuildings, gnomeBuildingRateBP, BP);
  const f = heroPassive(Hero.Foreman, heroes[Hero.Foreman] ?? 0);
  if (f > 0) fromBuildings = mulDiv(fromBuildings, BP + f, BP);
  let total = buildingSpecs[Building.Burrow]!.rate + fromBuildings;
  if (race === Race.Goblin) total = mulDiv(total, goblinRateBP, BP);
  return total;
}

/**
 * What a cave-in does to a mine: it disables one copy of the
 * building whose copy is worth the most, counting the active copies only
 * (those `disabled` already, by building, are left out), so that losing a
 * copy can drop the others below a milestone. It takes that production,
 * modifiers included. building is -1, and loss 0, for a mine without a
 * building left to disable.
 */
export function caveIn(race: Race, buildings: number[], disabled: number[], heroes: Heroes, paths: Paths = noPaths, crafts: Crafts = noCrafts, prodBP = BP): { building: number; loss: number } {
  const active = (b: number) => Math.max(0, (buildings[b] ?? 0) - (disabled[b] ?? 0));
  let raw = 0;
  for (const b of mines) raw += output(b, active(b), paths, crafts);
  let best = -1, bestDrop = 0;
  for (const b of mines) {
    const n = active(b);
    if (n === 0) continue;
    const drop = output(b, n, paths, crafts) - output(b, n - 1, paths, crafts);
    if (drop >= bestDrop) {
      best = b;
      bestDrop = drop;
    }
  }
  if (best < 0) return { building: -1, loss: 0 };
  return { building: best, loss: rateFrom(race, modded(raw, prodBP), heroes) - rateFrom(race, modded(raw - bestDrop, prodBP), heroes) };
}

/** What a cave-in that finds no building gives back to its sender: half its cost. */
export const caveInRefund = (cost: number) => applyBP(cost, caveInRefundBP);


// ── Sending to a teammate ──

/** The share of an express send that is destroyed. */
export const SendFeeBP = 2000;

/** What a teammate receives from an express send of `gems` MG. */
export const sendReceived = (gems: number) => applyBP(gems, BP - SendFeeBP);

/** The share of a convoy that is destroyed: it is cheaper, but slow and open to interception. */
export const ConvoyFeeBP = 800;

/** What a convoy of `gems` MG carries. */
export const convoyCarries = (gems: number) => applyBP(gems, BP - ConvoyFeeBP);

/** The share of a convoy an interception steals. */
export const interceptShareBP = 5000;

/**
 * A fake convoy (5 December, at the developer's request: "on peut
 * feinter le convoi et envoyer rien ? et rendre ça payant", then "Flat, like
 * an attack"): it carries nothing and looks like a real one. A flat price on
 * the sender's production, a little below an interception's (40 + 12 s), so
 * that catching one costs more than sending it.
 */
const decoySpec: CostSpec = { base: 30 * MG, seconds: 8 };
export const decoyCost = (rate: number) => capCost(priced(decoySpec, rate));

/** The part of baseRate that comes from buildings, the Burrow excluded: what Overtime doubles. */
export function buildingsRate(race: Race, buildings: number[], heroes: Heroes, paths: Paths = noPaths, crafts: Crafts = noCrafts, prodBP = BP): number {
  return baseRate(race, buildings, heroes, paths, crafts, prodBP) - baseRate(race, [], heroes, paths, crafts, prodBP);
}

export function rateAt(base: number, effects: Effect[], t: number): number {
  let rate = base;
  for (const e of effects) if (e.start <= t && t < e.end) rate += e.delta;
  return rate < 0 ? 0 : rate;
}

/** The total production in MG between t0 and t1, segment by segment. */
export function produced(base: number, effects: Effect[], t0: number, t1: number): number {
  if (t1 <= t0) return 0;
  const cuts = [t0, t1];
  for (const e of effects) {
    if (e.start > t0 && e.start < t1) cuts.push(e.start);
    if (e.end > t0 && e.end < t1) cuts.push(e.end);
  }
  cuts.sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!, b = cuts[i + 1]!;
    if (a === b) continue;
    total += rateAt(base, effects, a) * (b - a);
  }
  return total;
}

// ── The workshop: what matches of 5 minutes and more add to the shop ──

/**
 * Whether a match of length l opens the workshop: the Deep Drill, the
 * crafts, the boosts and the Quake (4 December, at the developer's request:
 * "je veux que le 6 minutes offre plus d'achats de gemmes et d'options pour
 * diversifier"). Not in 3 minutes, where everything else can be bought
 * already, nor in a story level.
 */
export const workshopOpen = (l: Length) => l === Length.Medium || l === Length.Long;

/** The one-time crafts a player bought, by Craft: 1 once bought. */
export type Crafts = number[];
export const NumCrafts = 4;
export const noCrafts: Crafts = [0, 0, 0, 0];

/** The craft that makes each kind of mine mine more. */
const craftOf: Partial<Record<number, Craft>> = {
  [Building.Prospector]: Craft.Lanterns,
  [Building.MineShaft]: Craft.Rails,
  [Building.CrystalForge]: Craft.Bellows,
};
const craftMineBP = 15000;
const craftCosts = [1000 * MG, 1200 * MG, 2500 * MG, 2500 * MG]; // Lanterns, Rails, Bellows, Reinforced Strongboxes
const reinforcedBP = 13000;
const reinforcedCapBP = 8000;
const reinforcedDwarfCapBP = 8500;

export function craftCost(c: Craft | number): number {
  return craftCosts[c] ?? fail("unknown craft");
}

/** What a craft would add to a player's production now, in MG per second: 0 for the Reinforced Strongboxes, or once bought. */
export function craftGain(c: Craft | number, race: Race, buildings: number[], heroes: Heroes, paths: Paths, crafts: Crafts): number {
  if (c < 0 || c >= NumCrafts) fail("unknown craft");
  if (c === Craft.ReinforcedStrongboxes || (crafts[c] ?? 0) > 0) return 0;
  const more = [...crafts];
  more[c] = 1;
  return baseRate(race, buildings, heroes, paths, more) - baseRate(race, buildings, heroes, paths, crafts);
}

/** The boosts: a price in seconds of the buyer's production, like the attacks, how long they work and recharge. */
interface BoostSpec {
  cost: CostSpec;
  lasts: number;
  cooldown: number;
}
export const NumBoosts = 3;
const boostSpecs: BoostSpec[] = [
  { cost: { base: 50 * MG, seconds: 10 }, lasts: 15, cooldown: 90 }, // Gem Fever: taps ×2
  { cost: { base: 50 * MG, seconds: 11 }, lasts: 15, cooldown: 90 }, // Overdrive: buildings ×2
  { cost: { base: 50 * MG, seconds: 15 }, lasts: 20, cooldown: 120 }, // Crystal Shield: attacks bounce off
];
/** What Gem Fever makes of a tap. */
const feverBP = 20000;

function boostSpec(b: Boost | number): BoostSpec {
  return boostSpecs[b] ?? fail("unknown boost");
}
export const boostCost = (b: Boost | number, rate: number) => capCost(priced(boostSpec(b).cost, rate));
export const boostLasts = (b: Boost | number) => boostSpec(b).lasts;
export const boostCooldown = (b: Boost | number) => boostSpec(b).cooldown;

/** The Quake: its tremors cut this share of what the target's buildings mine, for this long by length (the last one: StoryPace). */
export const quakeCutBP = 5000;
const quakeSeconds = [20, 33, 60, 30];
export const quakeLasts = (l: Length) => quakeSeconds[l] ?? fail("unknown length");

// ── Costs ──

const capCost = (cost: number) => (cost > MaxCost ? MaxCost : cost);

function priced(c: CostSpec, rate: number): number {
  if (rate < 0) fail("negative production rate");
  if (rate > div(MaxCost, c.seconds)) return MaxCost;
  return c.base + c.seconds * rate;
}

export function buildingCost(b: Building, owned: number, race: Race, heroes: Heroes, paths: Paths = noPaths): number {
  if (b === Building.Burrow) fail("the Burrow cannot be built");
  if (b === Building.GuardPost) fail("a Guard post is priced on production: guardPostCost");
  if (b < 0 || b >= NumBuildings) fail("unknown building");
  if (owned < 0) fail("negative building count");
  const s = buildingSpecs[b]!;
  let cost = s.baseCost;
  for (let i = 0; i < owned; i++) {
    cost = mulDiv(cost, s.growth, BP);
    if (cost >= MaxCost) return MaxCost;
  }
  if (race === Race.Sprite) cost = mulDiv(cost, spriteBuildingCostBP, BP);
  const d = heroPassive(Hero.Engineer, heroes[Hero.Engineer] ?? 0);
  if (d > 0) cost = mulDiv(cost, BP - d, BP);
  if (took(paths, Fork.Prospectors, 2) && (b === Building.Prospector || b === Building.MineShaft)) cost = mulDiv(cost, cheapPicksBP, BP);
  return capCost(cost);
}

/**
 * Prices follow the length of a match (4 December, at the developer's
 * request: "je veux que tout soit achetable"). The shop's fixed prices
 * (buildings, Strongboxes, Pickaxe and Instinct, heroes and their levels)
 * are multiplied by this, by Length, then StoryPace. Until then, a 3-minute
 * match had the prices of the 4-minute one and ended before a Mine Shaft, a
 * Crystal Forge, the Instinct or a second hero could pay for itself. Prices indexed on production (attacks, Guard posts) follow
 * the match by themselves. A story level keeps its prices: its difficulty was
 * measured with them.
 */
export const priceScaleBP = [4000, 8000, BP, BP]; // 80 % in 5 minutes since 4 December, when the 6-minute matches became 5

/** A fixed price of the shop in a match of length `l` (priceScaleBP). */
export function lengthPrice(l: Length, cost: number): number {
  const k = priceScaleBP[l] ?? fail("unknown length");
  return capCost(mulDiv(cost, k, BP));
}

export function attackCost(k: AttackKind | number, race: Race, rate: number): number {
  const spec = attackCosts[k] ?? fail("unknown attack kind");
  let cost = priced(spec, rate);
  if (race === Race.Gnome) cost = mulDiv(cost, gnomeAttackCostBP, BP);
  // The Gem Slimes' Quake costs half (5 December): the workshop's attack, for the attack race of the long matches.
  if (race === Race.Goblin && k === AttackKind.Quake) cost = mulDiv(cost, goblinQuakeCostBP, BP);
  return capCost(cost);
}

/** The share of a hoard Strongboxes keep from raids; the workshop's Reinforced Strongboxes make each protect 30 % more, up to 80 %. */
export function strongboxProtection(race: Race, strongboxes: number, reinforced = false): number {
  if (strongboxes < 0) fail("negative strongbox count");
  let protection = 0;
  let step = strongboxFirstBP;
  for (let i = 0; i < strongboxes && step > 0; i++) {
    protection += step;
    step = div(step, 2);
  }
  let limit = reinforced ? reinforcedCapBP : strongboxCapBP;
  if (race === Race.Dwarf) {
    protection = div(protection * dwarfStrongboxBP, BP);
    limit = reinforced ? reinforcedDwarfCapBP : strongboxDwarfCapBP;
  }
  if (reinforced) protection = div(protection * reinforcedBP, BP);
  return protection > limit ? limit : protection;
}

// ── Combat ──

export const MaxInFlight = 2;
const caveInRefundBP = 5000;
const ratsShareBP = 2500;
const raidShareBP = 2500;
const raidCapMultiple = 3;
const goblinRaidLootBP = 15000;
const goblinTravelBP = 7000;
const goblinThievesBP = 9200; // Goblin thieves reach the bridge 8 % sooner
const goblinQuakeCostBP = 5000;

export function travel(k: AttackKind | number, race: Race, l: Length): number {
  const t = timingsFor(l);
  let d: number;
  if (k === AttackKind.Rats) d = t.travelRats;
  else if (k === AttackKind.Raid) d = t.travelRaid;
  else if (k === CaveIn) d = t.travelCaveIn;
  else if (k === AttackKind.Trap) d = t.travelRats;
  else if (k === AttackKind.Quake) d = t.travelCaveIn;
  else if (k === AttackKind.Intercept) d = div(t.travelConvoy, 2); // half a convoy's: launched early enough, it gets there first
  else if (k === AttackKind.Convoy) return t.travelConvoy;
  else return fail("unknown attack kind");
  if (race === Race.Goblin) d = div(d * goblinTravelBP, BP);
  return d;
}

export function ratsDiversion(targetRate: number, attacker: Heroes): number {
  if (targetRate < 0) fail("negative production rate");
  let share = ratsShareBP;
  const s = heroPassive(Hero.RatTamer, attacker[Hero.RatTamer] ?? 0);
  if (s > 0) share = s;
  return mulDiv(targetRate, share, BP);
}

export function raidLoot(stock: number, protectionBP: number, attacker: Race, heroes: Heroes, cost: number): number {
  if (stock <= 0 || protectionBP >= BP) return 0;
  if (protectionBP < 0) fail("negative protection");
  let loot = applyBP(applyBP(stock, BP - protectionBP), raidShareBP);
  if (attacker === Race.Goblin) loot = applyBP(loot, goblinRaidLootBP);
  const p = heroPassive(Hero.Pilferer, heroes[Hero.Pilferer] ?? 0);
  if (p > 0) loot = applyBP(loot, BP + p);
  const limit = raidCapMultiple * cost;
  return loot > limit ? limit : loot;
}

// ── The tunnel troll ──

/** When the trolls come out, in seconds after the start: at a quarter and three quarters of the match. */
export const trollOffsets = (l: Length) => [div(secondsOf(l), 4), div(secondsOf(l) * 3, 4)];

const trollDurations = [30, 30, 60, 40]; // the last one: StoryPace; 30 in 5 minutes (36 in 6)

/** How long a troll stays in the tunnel, in seconds. */
export const trollDuration = (l: Length) => trollDurations[l] ?? fail("unknown length");

/** Its health: 90 hits per player, 15 s of tapping each at the full rate (45 before the 6 taps a second). */
export const trollHp = (players: number) => 90 * players;

/** Its chest, shared by the hits when it falls: 100 gems and 30 s of everyone's production. */
export const trollChest = (totalRate: number) => 100 * MG + 30 * totalRate;

/** What a troll that survives takes from the player who hit it least: 15 % of what Strongboxes do not protect. */
export const trollLoot = (stock: number, protectionBP: number) => (stock <= 0 ? 0 : applyBP(applyBP(stock, BP - protectionBP), 1500));

// ── Clicks ──

/**
 * Taps a second the server credits at most: 6 since 2 December, each
 * worth half a gem at the base; 3 before, worth a gem. Players tap faster
 * than 3 a second: they no longer lose taps, and tapping fast pays, while
 * what a second of tapping at the limit mines stays the same.
 */
export const MaxClicksPerSecond = 6;
/** The taps a second of the Engineer's Automaton: a third of a player's limit (2 December; the whole limit before, which made her win 87 % of the duels as a first hire). */
export const AutomatonClicksPerSecond = 2;
/** Seconds of clicking the bank holds at most. */
export const MineWindow = 60;
/** How long after the end the last mined gems can still be saved, for clicks made before the end. */
export const MineGrace = 10;

// Halved on 2 December with the taps a second: a second of tapping at the limit mines as much.
const clickBase = MG / 2;
const pickaxeStep = MG / 2;
// The Instinct's share of the buildings' mining, per level and per tap: 3 % since the 6-minute
// matches (2 December). At 5 %, 6 taps a second made each level +30 % of the production: by
// 6 minutes, taps mined more than all the buildings, the hoards were ×55 those of 3 minutes, and
// attacks no longer weighed.
const instinctShareBP = 300;
const spriteClickBP = 10650; // taps mine 6.5 % more (8 % until the paths)
const dwarfClickBP = 10000;

const upgradeSpecs = [
  { baseCost: 50 * MG, growth: 16000 }, // Pickaxe
  { baseCost: 300 * MG, growth: 25000 }, // Instinct: ×2.5 a level (×2 until 2 December)
];

/**
 * What one tap on the crystal mines, in MG: the base, the Pickaxe, a share
 * of the production per Instinct level, then the paths and the race.
 * `rush` says whether the match is in its last FinalRushSeconds; `tapBP`
 * is a story level's multiplier on the crystal.
 */
export function clickGain(race: Race, pickaxe: number, instinct: number, rate: number, paths: Paths = noPaths, rush = false, fever = false, tapBP = BP): number {
  if (pickaxe < 0 || instinct < 0) fail("negative upgrade level");
  if (rate < 0) fail("negative production rate");
  const share = took(paths, Fork.Instinct, 1) ? sharpInstinctShareBP : instinctShareBP;
  let gain = clickBase + pickaxe * pickaxeStep + (took(paths, Fork.Pickaxe, 1) ? goldenPick : 0) + applyBP(rate, instinct * share);
  if (took(paths, Fork.Pickaxe, 2)) gain = applyBP(gain, steadyHandBP);
  if (rush && took(paths, Fork.Instinct, 2)) gain = applyBP(gain, finalRushBP);
  if (race === Race.Sprite) gain = applyBP(gain, spriteClickBP);
  else if (race === Race.Dwarf) gain = applyBP(gain, dwarfClickBP);
  if (fever) gain = applyBP(gain, feverBP);
  return modded(gain, tapBP);
}

export function upgradeCost(u: Upgrade, level: number): number {
  const s = upgradeSpecs[u] ?? fail("unknown upgrade");
  if (level < 0) fail("negative upgrade level");
  let cost = s.baseCost;
  for (let i = 0; i < level; i++) {
    cost = mulDiv(cost, s.growth, BP);
    if (cost >= MaxCost) return MaxCost;
  }
  return cost;
}

/** What `ms` of clicking is worth, in MG, a click being worth `gain` MG. */
export function tapsWorth(ms: number, gain: number): number {
  if (ms <= 0 || gain <= 0) return 0;
  return mulDiv(ms, MaxClicksPerSecond * gain, 1000);
}

/**
 * What a save of `gems` MG is credited from a bank of `bank` ms worth
 * `worth` MG, the ms it uses, a share of the bank in proportion to the worth
 * it takes, rounded up, and the worth those ms take from the bank, also
 * rounded up: what rounding leaves over is lost, as a click cut short.
 */
export function mineFromWorth(gems: number, bank: number, worth: number): { credited: number; used: number; spent: number } {
  if (gems <= 0 || bank <= 0 || worth <= 0) return { credited: 0, used: 0, spent: 0 };
  if (gems >= worth) return { credited: worth, used: bank, spent: worth };
  let used = div(mulDiv(gems, bank, 1) + worth - 1, worth);
  if (used > bank) used = bank;
  let spent = div(mulDiv(worth, used, 1) + bank - 1, bank);
  if (spent > worth) spent = worth;
  return { credited: gems, used, spent };
}

/** What a save of `gems` MG is credited from a bank of `bank` ms, a click being worth `gain` MG, and the ms it uses. The taps that chase an intruder or hit the troll count this way, a tap being worth 1000. */
export function mineCredit(gems: number, gain: number, bank: number): { credited: number; used: number } {
  if (gain <= 0 || gems <= 0 || bank <= 0) return { credited: 0, used: 0 };
  const perSecond = MaxClicksPerSecond * gain;
  let credited = mulDiv(bank, perSecond, 1000);
  if (gems < credited) credited = gems;
  let used = div(credited * 1000 + perSecond - 1, perSecond);
  if (used > bank) used = bank;
  return { credited, used };
}

// ── How to play ──

/** The numbers the How to play cards show, read from these rules, so that the page never says what they no longer do. */
export function helpFacts(): HelpFacts {
  return {
    lengths: offeredLengths.map(secondsOf),
    tapsPerSecond: MaxClicksPerSecond,
    maxHeroes: MaxHeroes,
    milestones: [...milestoneCounts],
    buildings: [Building.Burrow, Building.Prospector, Building.MineShaft, Building.CrystalForge].map((b) => ({
      building: b,
      cost: buildingSpecs[b]!.baseCost,
      costs: offeredLengths.map((l) => lengthPrice(l, buildingSpecs[b]!.baseCost)),
      rate: buildingSpecs[b]!.rate,
    })),
    trollsPerMatch: trollOffsets(Length.Short).length,
  };
}

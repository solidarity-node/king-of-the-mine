// The pure rules of King of the Mine: units, tables, costs and production.
// It keeps no state; the engine of a match
// (game/match/) applies them.
//
// Units: gems are counted in milli-gems (MG) and production rates in
// milli-gems per second. Percentages are basis points (BP), where 10000 BP is
// 100 %. Times and durations are Unix seconds. Every computation is in
// integers, rounded towards zero as in Go.

import {
  applyBP,
  AttackKind,
  BP,
  type Boost,
  Building,
  Craft,
  Fork,
  Format,
  Hero,
  Length,
  Race,
  Upgrade,
  div,
  type HelpFacts,
  keptAfter,
  MG,
  mulDiv,
} from "@kingofthemine/core";
import { DomainError } from "../errors.ts";

// The integer arithmetic and the milli-gem are shared with the app, in core.
export { applyBP, BP, div, MG, mulDiv };

export const NumBuildings = 7;
export const NumUpgrades = 2;
export const NumHeroes = 6;
export const NumRaces = 4;
/**
 * The pace of a story level: an index into the tables of timings,
 * after the three lengths. The levels were tuned with the timings of a
 * 4-minute match, and keep them.
 */
export const StoryPace = 3;

/** What indexes the tables of timings: a match's Length, or StoryPace in a story level. */
export type Pace = Length | typeof StoryPace;

/** A move or a value the rules refuse. */
export class RuleError extends DomainError {}

const fail = (message: string): never => {
  throw new RuleError(`rules: ${message}`);
};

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

/**
 * Seconds a player waits before "Find a player" takes them again, once they
 * gave up a ranked match: leaving costs the others their match. Bots
 * and the story stay open.
 */
export const RankedLeaveWait = 300;

export function secondsOf(l: Length): number {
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
/** What a Guard post's tap takes from an intruder, once a second: two plain taps. */
export const GuardTapBP = 20000;

interface CostSpec {
  base: number; // MG
  seconds: number; // seconds of the buyer's production rate
}

// A fixed part, plus seconds of the buyer's production.
const attackCosts: Partial<Record<number, CostSpec>> = {
  [AttackKind.Rats]: { base: 30 * MG, seconds: 8 },
  [AttackKind.Raid]: { base: 40 * MG, seconds: 12 },
  [AttackKind.CaveIn]: { base: 40 * MG, seconds: 8 },
  [AttackKind.Intercept]: { base: 40 * MG, seconds: 12 }, // as a Raid
  [AttackKind.Trap]: { base: 20 * MG, seconds: 5 },
  [AttackKind.Quake]: { base: 60 * MG, seconds: 6 }, // the workshop's attack
};

/**
 * The settings of a trap: how much of the target's mining it cuts,
 * for how long at the reference scale (trapLengthBP), and its taps against the base. Left
 * alone, each takes the same; a strong one is quick to clear, a long one
 * thorny.
 */
const trapSettings = [
  // The quick one cuts the most in all: 12 s of mining, 10 and 8 for the others.
  { cutBP: 6000, lasts: 20, tapsBP: 5000 }, // Jaw trap
  { cutBP: 2500, lasts: 40, tapsBP: 10000 }, // Glue trap
  { cutBP: 1000, lasts: 80, tapsBP: 15000 }, // Brambles
];
/** Traps last longer in longer matches, as the Rats do: ×0.75 in 3 minutes, ×1.25 in 5, ×2.5 in 15, ×1 in a story level (StoryPace). */
const trapLengthBP = [7500, 12500, 25000, 10000];

export const NumTrapSettings = trapSettings.length;

export function trapSetting(setting: number, l: Pace): { cutBP: number; lasts: number; tapsBP: number } {
  const trap = trapSettings[setting] ?? fail("unknown trap setting");
  return { ...trap, lasts: div(trap.lasts * (trapLengthBP[l] ?? fail("unknown length")), BP) };
}

// Race modifiers, in BP.
const gnomeBuildingRateBP = 10300; // +3 % production from buildings, Burrow excluded
const gnomeAttackCostBP = 12500; // attacks cost 25 % more
const goblinRateBP = 10000; // total production unchanged
const dwarfStrongboxBP = 12000; // Strongboxes protect 20 % more
const dwarfTapBP = 13000; // taps on intruders count 30 % more
const spriteBuildingCostBP = 10700; // buildings cost 7 % more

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

// By length, then StoryPace. The thieves' run stays 8 s, the time to catch them.
const timings: Timings[] = [
  {
    lobby: 300,
    countdown: 10,
    travelRats: 12,
    travelRaid: 15,
    travelCaveIn: 18,
    ratsDuration: 27,
    caveInDuration: 24,
    attackCooldown: 18,
    raidShield: 18,
    thievesRun: 8,
    sendCooldown: 18,
    travelConvoy: 15,
  },
  {
    lobby: 300,
    countdown: 10,
    travelRats: 15,
    travelRaid: 20,
    travelCaveIn: 25,
    ratsDuration: 45,
    caveInDuration: 38,
    attackCooldown: 23,
    raidShield: 30,
    thievesRun: 8,
    sendCooldown: 30,
    travelConvoy: 20,
  },
  {
    lobby: 600,
    countdown: 10,
    travelRats: 30,
    travelRaid: 45,
    travelCaveIn: 60,
    ratsDuration: 90,
    caveInDuration: 75,
    attackCooldown: 45,
    raidShield: 75,
    thievesRun: 12,
    sendCooldown: 60,
    travelConvoy: 45,
  },
  {
    // StoryPace: a 4-minute match.
    lobby: 300,
    countdown: 10,
    travelRats: 16,
    travelRaid: 20,
    travelCaveIn: 24,
    ratsDuration: 36,
    caveInDuration: 32,
    attackCooldown: 24,
    raidShield: 24,
    thievesRun: 8,
    sendCooldown: 24,
    travelConvoy: 20,
  },
];

export function timingsFor(l: Pace): Timings {
  return timings[l] ?? fail("unknown length");
}

// ── Milestones: ×2 at 10 copies, ×4 at 25, ×8 at 50 ──

const milestoneCounts = [10, 25, 50];
const hasMilestones = (b: Building) => b >= Building.Prospector && b <= Building.CrystalForge;

/** What n copies of building b produce for each milestone reached: ×1, then ×2, ×4, ×8. */
export function milestone(b: Building, n: number): number {
  if (n < 0) fail("negative building count");
  let multiplier = 1;
  if (!hasMilestones(b)) return multiplier;
  for (const count of milestoneCounts) if (n >= count) multiplier *= 2;
  return multiplier;
}

/** The count of building b at the next milestone after n copies; 0 when none is left. */
export function nextMilestone(b: Building, n: number): number {
  if (!hasMilestones(b)) return 0;
  for (const count of milestoneCounts) if (n < count) return count;
  return 0;
}

// ── Paths at milestones ──

/** The path a player took at each fork, by Fork: 0 before the pick, then 1 or 2. */
export type Paths = readonly number[];
export const NumForks = 3;
export const noPaths: Paths = new Array<number>(NumForks).fill(0);
/** Deep Veins (Prospectors, path 1): Prospectors mine 50 % more. */
const deepVeinsBP = 15000;
/** Cheap Picks (Prospectors, path 2): Prospectors and Mine Shafts cost 35 % less. */
const cheapPicksBP = 6500;
/** Golden Pick (Pickaxe, path 1): half a gem more per tap, a Pickaxe level for free. */
const goldenPick = MG / 2;
/** Steady Hand (Pickaxe, path 2): taps mine 20 % more. */
const steadyHandBP = 12000;
/** Sharp Instinct (Instinct, path 1): each Instinct level gives 3.75 % of the buildings' mining per tap, not 3 %. */
const sharpInstinctShareBP = 375;
/** Final Rush (Instinct, path 2): in the last FinalRushSeconds of the match, taps mine twice as much. */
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
  let out = n * buildingSpecs[b]!.rate * milestone(b, n);
  if (b === Building.Prospector && took(paths, Fork.Prospectors, 1)) out = mulDiv(out, deepVeinsBP, BP);
  const craft = craftOf[b];
  if (craft !== undefined && (crafts[craft] ?? 0) > 0) out = mulDiv(out, CraftMineBP, BP);
  return out;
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
  // The economy heroes: their levels cost twice as much, their actives do not grow with the levels, and in
  // 5 minutes they last as long as in 3, while they recharge as in 5.
  {
    passiveBase: 1000,
    passiveStep: 125,
    duration: 15,
    cooldown: 90,
    durationStep: 0,
    levelCostBP: 20000,
    durationScaleBP: [6000, 6000, 9000, 8000],
  }, // Foreman
  {
    passiveBase: 1000,
    passiveStep: 125,
    duration: 20,
    cooldown: 90,
    durationStep: 0,
    levelCostBP: 20000,
    durationScaleBP: [6000, 6000, 9000, 8000],
  }, // Engineer
  { passiveBase: 4000, passiveStep: 250, duration: 0, cooldown: 90 }, // Rat Tamer
  { passiveBase: 10000, passiveStep: 1000, duration: 0, cooldown: 120 }, // Pilferer
  { passiveBase: 3000, passiveStep: 500, duration: 15, cooldown: 160 }, // Sentinel: thieves run longer
  { passiveBase: 6000, passiveStep: 500, duration: 0, cooldown: 90 }, // Ferret Breeder: taps on intruders count more
];

const hireCosts = [150 * MG, 600 * MG, 2400 * MG];
const heroDurationStepBP = 2000;
const heroCooldownStepBP = 1000;
/** Hero timings per length: ×0.6 in 3 minutes, ×0.75 in 5, ×1.5 in 15, ×0.8 in a story level (StoryPace). */
const lengthScaleBP = [6000, 7500, 15000, 8000];

export const heroCount = (h: Heroes) => h.filter((level) => level > 0).length;

export function hireCost(hired: number): number {
  if (hired < 0 || hired >= MaxHeroes) fail("no hero left to hire");
  return hireCosts[hired]!;
}

/** What the next level of a hero at `level` costs: 150, 300, 600 then 1,200 gems, whichever hero, whenever hired; twice as much for the economy heroes. */
export function heroLevelCost(level: number, hero?: Hero): number {
  if (level < 1 || level >= MaxHeroLevel) fail("no level to buy");
  const cost = hireCosts[0]! * 2 ** (level - 1);
  const scaleBP = hero === undefined ? BP : ((heroSpecs[hero] ?? fail("unknown hero")).levelCostBP ?? BP);
  return mulDiv(cost, scaleBP, BP);
}

/** A hero's passive at `level`, in BP; 0 for a hero not hired. */
export function heroPassive(hero: Hero, level: number): number {
  const spec = heroSpecs[hero] ?? fail("unknown hero");
  if (level < 0 || level > MaxHeroLevel) fail("unknown hero level");
  if (level === 0) return 0;
  return spec.passiveBase + (level - 1) * spec.passiveStep;
}

function checkedHeroSpec(hero: Hero, level: number, l: Pace): HeroSpec {
  const spec = heroSpecs[hero] ?? fail("unknown hero");
  if (level < 1 || level > MaxHeroLevel) fail("unknown hero level");
  if (l < 0 || l >= lengthScaleBP.length) fail("unknown length");
  return spec;
}

/** v × a × b, a and b in BP, rounded to the nearest unit. */
const scaled = (v: number, a: number, b: number) => div(v * a * b + (BP * BP) / 2, BP * BP);

/** How long a hero's active lasts at `level` in a match of pace l, in seconds; 0 for an instant active. */
export function heroDuration(hero: Hero, level: number, l: Pace): number {
  const spec = checkedHeroSpec(hero, level, l);
  if (spec.duration === 0) return 0;
  return scaled(
    spec.duration,
    (spec.durationScaleBP ?? lengthScaleBP)[l]!,
    BP + (level - 1) * (spec.durationStep ?? heroDurationStepBP),
  );
}

/** How long a hero's active takes to recharge at `level` in a match of pace l, in seconds. */
export function heroCooldown(hero: Hero, level: number, l: Pace): number {
  const spec = checkedHeroSpec(hero, level, l);
  const step = spec.duration === 0 ? heroCooldownStepBP : 0;
  return scaled(spec.cooldown, lengthScaleBP[l]!, BP - (level - 1) * step);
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
  [AttackKind.Rats]: { count: 6, minTaps: 4, maxTaps: 16 },
  [AttackKind.Raid]: { count: 5, minTaps: 4, maxTaps: 12 },
  [AttackKind.CaveIn]: { count: 4, minTaps: 6, maxTaps: 24 },
  [AttackKind.Trap]: { count: 1, minTaps: 6, maxTaps: 24 }, // then times its setting's taps
  [AttackKind.Quake]: { count: 4, minTaps: 6, maxTaps: 24 }, // tremors, each holding a quarter of the cut
};

export function intruderSpec(kind: AttackKind | number): IntruderSpec {
  return intruderSpecs[kind] ?? fail("unknown attack kind");
}

/**
 * Chasing a whole attack costs its target about this share of what the
 * attack cost, in taps not spent on the crystal: a dear attack brings tough
 * intruders, and a good Pickaxe makes them easier. At the same price as the
 * attack, chasing pays only while the intruders would take more: a choice.
 */
export const ChaseShareBP = 10000;

/** The taps one intruder of an attack that cost `cost` takes, for a target whose click yields `targetClick`; a trap's setting then scales them. */
export function intruderTaps(kind: AttackKind | number, cost: number, targetClick: number, tapsBP = BP): number {
  const spec = intruderSpec(kind);
  const taps = div(applyBP(cost, ChaseShareBP), Math.max(1, targetClick) * spec.count);
  const bounded = Math.min(Math.max(taps, spec.minTaps), spec.maxTaps);
  return Math.max(1, div(bounded * tapsBP, BP));
}

/** What one tap of this player takes from an intruder, in BP of a tap: 30 % more for a Dwarf, more with the Ferret Breeder. */
export function tapPower(race: Race, heroes: Heroes): number {
  let power = race === Race.Dwarf ? dwarfTapBP : BP;
  const ferrets = heroPassive(Hero.FerretBreeder, heroes[Hero.FerretBreeder] ?? 0);
  if (ferrets > 0) power = applyBP(power, BP + ferrets);
  return power;
}

/**
 * How long thieves take to reach the bridge of a mine whose player has these
 * heroes: longer against a Sentinel, faster when Goblins send them; any
 * other race when `attacker` is left out.
 */
export function thievesRun(l: Pace, defender: Heroes, attacker?: Race): number {
  let seconds = timingsFor(l).thievesRun;
  if (attacker === Race.Goblin) seconds = div(seconds * goblinThievesBP, BP);
  const sentinel = heroPassive(Hero.Sentinel, defender[Hero.Sentinel] ?? 0);
  if (sentinel > 0) seconds = div(seconds * (BP + sentinel), BP);
  return seconds;
}

/** Splits `total` into `n` shares as equal as can be, the first ones taking the remainder. */
export function split(total: number, n: number): number[] {
  const each = div(total, n),
    rest = total - each * n;
  return Array.from({ length: n }, (_, i) => each + (i < rest ? 1 : 0));
}

// ── Production ──

/** Changes a player's production by Delta MG/s during [start, end). Frozen when it begins. */
export interface Effect {
  start: number;
  end: number;
  delta: number;
  /** The attack that caused it, 0 for a hero's active or a boost. */
  source: number;
  /** For a cave-in: the building it disabled one copy of. */
  building?: number;
  /** For Rats, a trap or a Quake: which intruder of the attack it is; chasing that intruder ends it. */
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
export const modded = (value: number, bp: number) => (bp === BP ? value : mulDiv(value, bp, BP));

export function baseRate(
  race: Race,
  buildings: number[],
  heroes: Heroes,
  paths: Paths = noPaths,
  crafts: Crafts = noCrafts,
  prodBP = BP,
): number {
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
  const foreman = heroPassive(Hero.Foreman, heroes[Hero.Foreman] ?? 0);
  if (foreman > 0) fromBuildings = mulDiv(fromBuildings, BP + foreman, BP);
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
export function caveIn(
  race: Race,
  buildings: number[],
  disabled: number[],
  heroes: Heroes,
  paths: Paths = noPaths,
  crafts: Crafts = noCrafts,
  prodBP = BP,
): { building: number; loss: number } {
  const active = (b: number) => Math.max(0, (buildings[b] ?? 0) - (disabled[b] ?? 0));
  let raw = 0;
  for (const b of mines) raw += output(b, active(b), paths, crafts);
  let best = -1,
    bestDrop = 0;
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
  return {
    building: best,
    loss: rateFrom(race, modded(raw, prodBP), heroes) - rateFrom(race, modded(raw - bestDrop, prodBP), heroes),
  };
}

/** What a cave-in that finds no building gives back to its sender: half its cost. */
export const caveInRefund = (cost: number) => applyBP(cost, CaveInRefundBP);

// ── Sending to a teammate ──

/** The share of an express send that is destroyed. */
export const SendFeeBP = 2000;

/** What a teammate receives from an express send of `gems` MG. */
export const sendReceived = (gems: number) => keptAfter(gems, SendFeeBP);

/** The fewest gems a send or a convoy may carry, in MG. */
export const MinSend = MG;

/** The share of a convoy that is destroyed: it is cheaper, but slow and open to interception. */
export const ConvoyFeeBP = 800;

/** What a convoy of `gems` MG carries. */
export const convoyCarries = (gems: number) => keptAfter(gems, ConvoyFeeBP);

/** The share of a convoy an interception steals. */
export const InterceptShareBP = 5000;

/**
 * A fake convoy: it carries nothing and looks like a real one. Priced
 * a little below an interception, so that catching one costs more than
 * sending it.
 */
const decoySpec: CostSpec = { base: 30 * MG, seconds: 8 };
export const decoyCost = (rate: number) => capCost(priced(decoySpec, rate));

/** The part of baseRate that comes from buildings, the Burrow excluded: what Overtime doubles. */
export function buildingsRate(
  race: Race,
  buildings: number[],
  heroes: Heroes,
  paths: Paths = noPaths,
  crafts: Crafts = noCrafts,
  prodBP = BP,
): number {
  return baseRate(race, buildings, heroes, paths, crafts, prodBP) - baseRate(race, [], heroes, paths, crafts, prodBP);
}

/** A production of `base` MG/s at t, with the effects that work then; never below 0. */
export function rateAt(base: number, effects: Effect[], t: number): number {
  let rate = base;
  for (const effect of effects) if (effect.start <= t && t < effect.end) rate += effect.delta;
  return Math.max(0, rate);
}

/** The total production in MG between t0 and t1, segment by segment. */
export function produced(base: number, effects: Effect[], t0: number, t1: number): number {
  if (t1 <= t0) return 0;
  const cuts = [t0, t1];
  for (const effect of effects) {
    if (effect.start > t0 && effect.start < t1) cuts.push(effect.start);
    if (effect.end > t0 && effect.end < t1) cuts.push(effect.end);
  }
  cuts.sort((a, b) => a - b);
  let total = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i]!,
      b = cuts[i + 1]!;
    if (a === b) continue;
    total += rateAt(base, effects, a) * (b - a);
  }
  return total;
}

// ── The workshop: what matches of 5 minutes and more add to the shop ──

/**
 * Whether a match of length l opens the workshop: the Deep Drill, the
 * crafts, the boosts and the Quake. Not in 3 minutes, where everything else
 * can be bought already, nor in a story level.
 */
export const workshopOpen = (l: Length) => l === Length.Medium || l === Length.Long;

/** The one-time crafts a player bought, by Craft: 1 once bought. */
export type Crafts = number[];
export const NumCrafts = 4;
export const noCrafts: Crafts = new Array<number>(NumCrafts).fill(0);

/** The craft that makes each kind of mine mine more. */
const craftOf: Partial<Record<number, Craft>> = {
  [Building.Prospector]: Craft.Lanterns,
  [Building.MineShaft]: Craft.Rails,
  [Building.CrystalForge]: Craft.Bellows,
};
export const CraftMineBP = 15000;
const craftCosts = [1000 * MG, 1200 * MG, 2500 * MG, 2500 * MG]; // Lanterns, Rails, Bellows, Reinforced Strongboxes
const reinforcedBP = 13000;
const reinforcedCapBP = 8000;
const reinforcedDwarfCapBP = 8500;

export function craftCost(c: Craft | number): number {
  return craftCosts[c] ?? fail("unknown craft");
}

/** What a craft would add to a player's production now, in MG per second: 0 for the Reinforced Strongboxes, or once bought. */
export function craftGain(
  c: Craft | number,
  race: Race,
  buildings: number[],
  heroes: Heroes,
  paths: Paths,
  crafts: Crafts,
): number {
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
export const QuakeCutBP = 5000;
const quakeSeconds = [20, 33, 60, 30];
export const quakeLasts = (l: Pace) => quakeSeconds[l] ?? fail("unknown length");

// ── Costs ──

const capCost = (cost: number) => Math.min(cost, MaxCost);

function priced(spec: CostSpec, rate: number): number {
  if (rate < 0) fail("negative production rate");
  if (rate > div(MaxCost, spec.seconds)) return MaxCost;
  return spec.base + spec.seconds * rate;
}

export function buildingCost(b: Building, owned: number, race: Race, heroes: Heroes, paths: Paths = noPaths): number {
  if (b === Building.Burrow) fail("the Burrow cannot be built");
  if (b === Building.GuardPost) fail("a Guard post is priced on production: guardPostCost");
  if (b < 0 || b >= NumBuildings) fail("unknown building");
  if (owned < 0) fail("negative building count");
  const spec = buildingSpecs[b]!;
  let cost = spec.baseCost;
  for (let i = 0; i < owned; i++) {
    cost = mulDiv(cost, spec.growth, BP);
    if (cost >= MaxCost) return MaxCost;
  }
  if (race === Race.Sprite) cost = mulDiv(cost, spriteBuildingCostBP, BP);
  const discount = heroPassive(Hero.Engineer, heroes[Hero.Engineer] ?? 0);
  if (discount > 0) cost = mulDiv(cost, BP - discount, BP);
  if (took(paths, Fork.Prospectors, 2) && (b === Building.Prospector || b === Building.MineShaft))
    cost = mulDiv(cost, cheapPicksBP, BP);
  return capCost(cost);
}

/**
 * The shop's fixed prices (buildings, Strongboxes, Pickaxe and Instinct,
 * heroes and their levels) by Length, then StoryPace: 40 % in 3 minutes,
 * 80 % in 5. Prices indexed on production (attacks,
 * Guard posts) follow the match by themselves.
 */
export const priceScaleBP = [4000, 8000, BP, BP];

/** A fixed price of the shop in a match of length `l` (priceScaleBP). */
export function lengthPrice(l: Pace, cost: number): number {
  const scaleBP = priceScaleBP[l] ?? fail("unknown length");
  return capCost(mulDiv(cost, scaleBP, BP));
}

export function attackCost(kind: AttackKind | number, race: Race, rate: number): number {
  const spec = attackCosts[kind] ?? fail("unknown attack kind");
  let cost = priced(spec, rate);
  if (race === Race.Gnome) cost = mulDiv(cost, gnomeAttackCostBP, BP);
  // The Gem Slimes' Quake costs half.
  if (race === Race.Goblin && kind === AttackKind.Quake) cost = mulDiv(cost, goblinQuakeCostBP, BP);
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
  return Math.min(protection, limit);
}

// ── Combat ──

export const MaxInFlight = 2;
export const CaveInRefundBP = 5000;
const ratsShareBP = 2500;
const raidShareBP = 2500;
const raidCapMultiple = 3;
const goblinRaidLootBP = 15000;
const goblinTravelBP = 7000;
const goblinThievesBP = 9200; // Goblin thieves reach the bridge 8 % sooner
const goblinQuakeCostBP = 5000;

/** How long an attack or a convoy of `kind` sent by `race` travels in a match of pace l, in seconds. Goblins' attacks travel faster. */
export function travel(kind: AttackKind | number, race: Race, l: Pace): number {
  const timing = timingsFor(l);
  if (kind === AttackKind.Convoy) return timing.travelConvoy;
  const seconds = attackTravel(kind, timing);
  return race === Race.Goblin ? div(seconds * goblinTravelBP, BP) : seconds;
}

/** How long an attack of `kind` travels before the race's bonus. */
function attackTravel(kind: AttackKind | number, timing: Timings): number {
  switch (kind) {
    case AttackKind.Rats:
    case AttackKind.Trap:
      return timing.travelRats;
    case AttackKind.Raid:
      return timing.travelRaid;
    case AttackKind.CaveIn:
    case AttackKind.Quake:
      return timing.travelCaveIn;
    case AttackKind.Intercept:
      // Half a convoy's: launched early enough, it gets there first.
      return div(timing.travelConvoy, 2);
    default:
      return fail("unknown attack kind");
  }
}

export function ratsDiversion(targetRate: number, attacker: Heroes): number {
  if (targetRate < 0) fail("negative production rate");
  let share = ratsShareBP;
  const tamer = heroPassive(Hero.RatTamer, attacker[Hero.RatTamer] ?? 0);
  if (tamer > 0) share = tamer;
  return mulDiv(targetRate, share, BP);
}

export function raidLoot(stock: number, protectionBP: number, attacker: Race, heroes: Heroes, cost: number): number {
  if (stock <= 0 || protectionBP >= BP) return 0;
  if (protectionBP < 0) fail("negative protection");
  let loot = applyBP(applyBP(stock, BP - protectionBP), raidShareBP);
  if (attacker === Race.Goblin) loot = applyBP(loot, goblinRaidLootBP);
  const pilferer = heroPassive(Hero.Pilferer, heroes[Hero.Pilferer] ?? 0);
  if (pilferer > 0) loot = applyBP(loot, BP + pilferer);
  return Math.min(loot, raidCapMultiple * cost);
}

// ── The tunnel troll ──

/** When the trolls come out, in seconds after the start: at a quarter and three quarters of the match. */
export const trollOffsets = (l: Length) => [div(secondsOf(l), 4), div(secondsOf(l) * 3, 4)];

const trollDurations = [30, 30, 60, 40]; // by Length, then StoryPace

/** How long a troll stays in the tunnel, in seconds. */
export const trollDuration = (l: Pace) => trollDurations[l] ?? fail("unknown length");

/** Its health: 90 hits per player, 15 s of tapping each at the full rate. */
export const trollHp = (players: number) => 90 * players;

/** Its chest, shared by the hits when it falls: 100 gems and 30 s of everyone's production. */
export const trollChest = (totalRate: number) => 100 * MG + 30 * totalRate;

/** The share of what Strongboxes do not protect that a troll still standing takes from the player who hit it least. */
export const TrollLootBP = 1500;

/** What a troll that survives takes from the player who hit it least: TrollLootBP of what Strongboxes do not protect. */
export const trollLoot = (stock: number, protectionBP: number) =>
  stock <= 0 ? 0 : applyBP(applyBP(stock, BP - protectionBP), TrollLootBP);

// ── Clicks ──

/** Taps a second the server credits at most, each worth half a gem at the base. */
export const MaxClicksPerSecond = 6;
/** The taps a second of the Engineer's Automaton: a third of a player's limit. */
export const AutomatonClicksPerSecond = 2;
/** Seconds of clicking the bank holds at most. */
export const MineWindow = 60;
/** How long after the end the last mined gems can still be saved, for clicks made before the end. */
export const MineGrace = 10;

const clickBase = MG / 2;
const pickaxeStep = MG / 2;
/** The Instinct's share of the buildings' mining, per level and per tap. */
const instinctShareBP = 300;
const spriteClickBP = 10650; // taps mine 6.5 % more
const dwarfClickBP = 10000;

const upgradeSpecs = [
  { baseCost: 50 * MG, growth: 16000 }, // Pickaxe
  { baseCost: 300 * MG, growth: 25000 }, // Instinct: ×2.5 a level
];

/** What a tap on the crystal depends on, besides the race: see clickGain. */
export interface Tap {
  /** The Pickaxe's and the Instinct's levels. */
  pickaxe: number;
  instinct: number;
  /** The production the Instinct shares, in MG per second. */
  rate: number;
  /** The paths taken: none when left out. */
  paths?: Paths;
  /** Whether the match is in its last FinalRushSeconds. */
  rush?: boolean;
  /** Whether Gem Fever works. */
  fever?: boolean;
  /** A story level's multiplier on the crystal: BP when left out. */
  tapBP?: number;
}

/**
 * What one tap on the crystal mines, in MG: the base, the Pickaxe, a share
 * of the production per Instinct level, then the paths, the race,
 * Gem Fever and a story level's multiplier.
 */
export function clickGain(race: Race, tap: Tap): number {
  const { pickaxe, instinct, rate, paths = noPaths, rush = false, fever = false, tapBP = BP } = tap;
  if (pickaxe < 0 || instinct < 0) fail("negative upgrade level");
  if (rate < 0) fail("negative production rate");
  const share = took(paths, Fork.Instinct, 1) ? sharpInstinctShareBP : instinctShareBP;
  let gain =
    clickBase +
    pickaxe * pickaxeStep +
    (took(paths, Fork.Pickaxe, 1) ? goldenPick : 0) +
    applyBP(rate, instinct * share);
  if (took(paths, Fork.Pickaxe, 2)) gain = applyBP(gain, steadyHandBP);
  if (rush && took(paths, Fork.Instinct, 2)) gain = applyBP(gain, finalRushBP);
  if (race === Race.Sprite) gain = applyBP(gain, spriteClickBP);
  else if (race === Race.Dwarf) gain = applyBP(gain, dwarfClickBP);
  if (fever) gain = applyBP(gain, feverBP);
  return modded(gain, tapBP);
}

export function upgradeCost(u: Upgrade, level: number): number {
  const spec = upgradeSpecs[u] ?? fail("unknown upgrade");
  if (level < 0) fail("negative upgrade level");
  let cost = spec.baseCost;
  for (let i = 0; i < level; i++) {
    cost = mulDiv(cost, spec.growth, BP);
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
export function mineFromWorth(
  gems: number,
  bank: number,
  worth: number,
): { credited: number; used: number; spent: number } {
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
    offered: [...offeredLengths],
    races: [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite].map((race) => ({ race, perks: racePerks(race) })),
  };
}

/** A share in basis points as a percent, with one decimal when it is not whole: 650 → "6.5 %". */
const percentOf = (bp: number) => `${bp % 100 === 0 ? bp / 100 : (bp / 100).toFixed(1)} %`;
/** How much more a multiplier above BP gives, and how much less one below BP. */
const more = (bp: number) => percentOf(bp - BP);
const less = (bp: number) => percentOf(BP - bp);

/** What a race does differently, in the words of the app's race cards, from the values above. */
export function racePerks(race: Race): string {
  switch (race) {
    case Race.Gnome:
      return `Buildings mine ${more(gnomeBuildingRateBP)} more. Attacks cost ${more(gnomeAttackCostBP)} more.`;
    case Race.Goblin:
      return (
        `Raids steal ${more(goblinRaidLootBP)} more, attacks land ${less(goblinTravelBP)} sooner, ` +
        `thieves reach the bridge ${less(goblinThievesBP)} sooner, and the Quake costs ${less(goblinQuakeCostBP)} less.`
      );
    case Race.Dwarf:
      return `Strongboxes protect ${more(dwarfStrongboxBP)} more. Taps on intruders count ${more(dwarfTapBP)} more.`;
    case Race.Sprite:
      return `Clicks give ${more(spriteClickBP)} more. Buildings cost ${more(spriteBuildingCostBP)} more.`;
    default:
      return fail("unknown race");
  }
}

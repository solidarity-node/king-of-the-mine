// The heroes of the tavern: their price, their
// passive by level, and how long their active lasts and recharges.

import { type Hero, MG } from "@kingofthemine/core";
import { BP, div, fail, mulDiv, type Pace } from "./units.ts";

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

export const heroCount = (heroes: Heroes) => heroes.filter((level) => level > 0).length;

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

function checkedHeroSpec(hero: Hero, level: number, pace: Pace): HeroSpec {
  const spec = heroSpecs[hero] ?? fail("unknown hero");
  if (level < 1 || level > MaxHeroLevel) fail("unknown hero level");
  if (pace < 0 || pace >= lengthScaleBP.length) fail("unknown length");
  return spec;
}

/** A value under two multipliers in BP, rounded to the nearest unit. */
const scaled = (value: number, firstBP: number, secondBP: number) =>
  div(value * firstBP * secondBP + (BP * BP) / 2, BP * BP);

/** How long a hero's active lasts at `level` at this pace, in seconds; 0 for an instant active. */
export function heroDuration(hero: Hero, level: number, pace: Pace): number {
  const spec = checkedHeroSpec(hero, level, pace);
  if (spec.duration === 0) return 0;
  return scaled(
    spec.duration,
    (spec.durationScaleBP ?? lengthScaleBP)[pace]!,
    BP + (level - 1) * (spec.durationStep ?? heroDurationStepBP),
  );
}

/** How long a hero's active takes to recharge at `level` at this pace, in seconds. */
export function heroCooldown(hero: Hero, level: number, pace: Pace): number {
  const spec = checkedHeroSpec(hero, level, pace);
  const step = spec.duration === 0 ? heroCooldownStepBP : 0;
  return scaled(spec.cooldown, lengthScaleBP[pace]!, BP - (level - 1) * step);
}

/** What Overtime makes of the buildings' mining while it works, in BP: ×2. */
export const OvertimeBP = 20000;

/** What the Engineer's Automaton taps each second while it works: a third of a player's limit. */
export const AutomatonClicksPerSecond = 2;

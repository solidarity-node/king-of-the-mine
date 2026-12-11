// The units of the rules, the lengths of a match and the shape of a
// price.
//
// Gems are counted in milli-gems (MG) and production rates in milli-gems per
// second. Percentages are basis points (BP), where 10000 BP is 100 %. Times
// and durations are Unix seconds. Every computation is in integers, rounded
// towards zero as in Go.

import { applyBP, BP, div, Format, Length, MG, mulDiv } from "@kingofthemine/core";
import { DomainError } from "../../errors.ts";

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

/** A move or a value the game refuses: the rules, or the state of the match. */
export class GameError extends DomainError {}

/** Refuses a value the rules do not know. */
export const fail = (message: string): never => {
  throw new GameError(`rules: ${message}`);
};

export function seatsOf(format: Format): number {
  if (format === Format.Duel) return 2;
  if (format === Format.Teams) return 4;
  return fail("unknown format");
}

/**
 * The lengths a new match may have. 15 minutes stays in the rules (the
 * simulator and the tests play it), but no new match gets it while there are
 * few players: two lengths split the queue less than three.
 */
export const offeredLengths: readonly Length[] = [Length.Short, Length.Medium];

/** The lengths of a match, in the order of Length. */
export const AllLengths: readonly Length[] = [Length.Short, Length.Medium, Length.Long];

/**
 * The gems each player starts a match with, by Length: in 3 and 5 minutes,
 * enough for a Mine Shaft or a hero from the first second, so that a person
 * who taps 2 or 3 times a second sees the whole shop before the end
 * (measured with the simulator's people). A story level gives its own.
 */
const startingStocks = [300 * MG, 500 * MG, 100 * MG];

export function startingStock(length: Length): number {
  return startingStocks[length] ?? fail("unknown length");
}

/**
 * Seconds a player waits before "Find a player" takes them again, once they
 * surrendered a ranked match: leaving costs the others their match. Bots
 * and the story stay open.
 */
export const RankedLeaveWait = 300;

export function secondsOf(length: Length): number {
  if (length === Length.Short) return 180;
  if (length === Length.Medium) return 300;
  if (length === Length.Long) return 900;
  return fail("unknown length");
}

// ── Prices ──

/** Bounds every price, far beyond what any player can afford. */
export const MaxCost = 1_000_000_000 * MG;

/** A price that follows the buyer's production: a fixed part, plus seconds of their production. */
export interface CostSpec {
  /** MG. */
  base: number;
  /** Seconds of the buyer's production rate. */
  seconds: number;
}

export const capCost = (cost: number) => Math.min(cost, MaxCost);

/** A price of `spec` for a buyer producing `rate` MG per second. */
export function priced(spec: CostSpec, rate: number): number {
  if (rate < 0) fail("negative production rate");
  if (rate > div(MaxCost, spec.seconds)) return MaxCost;
  return spec.base + spec.seconds * rate;
}

/** value × multiplier / divisor, rounded up, for values of 0 and more: exact as mulDiv. */
export function mulDivUp(value: number, multiplier: number, divisor: number): number {
  const down = mulDiv(value, multiplier, divisor);
  const product = value * multiplier;
  if (Math.abs(product) < 2 ** 40) return product % divisor === 0 ? down : down + 1;
  const exact = BigInt(Math.trunc(value)) * BigInt(Math.trunc(multiplier));
  return exact % BigInt(divisor) === 0n ? down : down + 1;
}

/** numerator / divisor, rounded up, for values of 0 and more. */
export const divUp = (numerator: number, divisor: number) => div(numerator + divisor - 1, divisor);

/** A value under a multiplier in BP: unchanged at BP, as a story level's neutral multiplier. */
export const modded = (value: number, multiplierBP: number) =>
  multiplierBP === BP ? value : mulDiv(value, multiplierBP, BP);

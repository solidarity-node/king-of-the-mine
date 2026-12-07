// Intruders: an attack lands in the target's mine as
// intruders, chased by tapping. How many, how tough, how hard a tap hits
// them, and how long thieves take to reach the bridge.

import { AttackKind, Hero, Race } from "@kingofthemine/core";
import { heroPassive, type Heroes } from "./heroes.ts";
import { dwarfTapBP, goblinThievesBP } from "./races.ts";
import { timingsFor } from "./timings.ts";
import { applyBP, BP, div, fail, type Pace } from "./units.ts";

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

/** The taps one intruder of an attack that cost `cost` takes, for a target whose tap yields `targetTapGain`; a trap's setting then scales them. */
export function intruderTaps(kind: AttackKind | number, cost: number, targetTapGain: number, tapsBP = BP): number {
  const spec = intruderSpec(kind);
  const taps = div(applyBP(cost, ChaseShareBP), Math.max(1, targetTapGain) * spec.count);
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
export function thievesRun(pace: Pace, defender: Heroes, attacker?: Race): number {
  let seconds = timingsFor(pace).thievesRun;
  if (attacker === Race.Goblin) seconds = div(seconds * goblinThievesBP, BP);
  const sentinel = heroPassive(Hero.Sentinel, defender[Hero.Sentinel] ?? 0);
  if (sentinel > 0) seconds = div(seconds * (BP + sentinel), BP);
  return seconds;
}

/** Splits `total` into `parts` shares as equal as can be, the first ones taking the remainder. */
export function split(total: number, parts: number): number[] {
  const each = div(total, parts);
  const rest = total - each * parts;
  return Array.from({ length: parts }, (_, i) => each + (i < rest ? 1 : 0));
}

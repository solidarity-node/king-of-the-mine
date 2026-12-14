// Production: what a player's buildings
// mine each second, with the milestones, the paths, the crafts, the race and
// the heroes; the effects that change it for a while; and what a cave-in
// takes.

import { Building, Craft, Fork, Hero, Length, Race } from "@kingofthemine/core";
import { buildingSpecs, mines } from "./buildings.ts";
import { heroPassive, type Heroes } from "./heroes.ts";
import { milestone } from "./milestones.ts";
import { deepVeinsBP, noPaths, type Paths, took } from "./paths.ts";
import { gnomeBuildingRateBP, goblinRateBP } from "./races.ts";
import { BP, fail, modded, mulDiv, type Pace } from "./units.ts";
import { craftOf, CraftMineBP, type Crafts, NumCrafts, noCrafts } from "./workshop.ts";

/** Changes a player's production by `delta` MG/s during [start, end). Frozen when it begins. */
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

/**
 * The pace of a match sets the Prospectors' first milestone (milestoneCountsOf).
 * The functions below default to a pace where it is 10, the tables' values.
 */
const tablePace: Pace = Length.Long;

/** What `count` copies of a building mine, before the race's and the heroes' modifiers: milestones, Deep Veins and the workshop's crafts included. */
function output(building: Building, count: number, paths: Paths, crafts: Crafts, pace: Pace): number {
  let mined = count * buildingSpecs[building]!.rate * milestone(building, count, pace);
  if (building === Building.Prospector && took(paths, Fork.Prospectors, 1)) mined = mulDiv(mined, deepVeinsBP, BP);
  const craft = craftOf[building];
  if (craft !== undefined && (crafts[craft] ?? 0) > 0) mined = mulDiv(mined, CraftMineBP, BP);
  return mined;
}

export function baseRate(
  race: Race,
  buildings: number[],
  heroes: Heroes,
  paths: Paths = noPaths,
  crafts: Crafts = noCrafts,
  prodBP = BP,
  pace: Pace = tablePace,
): number {
  let fromBuildings = 0;
  for (const building of mines) {
    const count = buildings[building] ?? 0;
    if (count < 0) fail("negative building count");
    fromBuildings += output(building, count, paths, crafts, pace);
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

/** The part of baseRate that comes from buildings, the Burrow excluded: what Overtime and Overdrive multiply. */
export function buildingsRate(
  race: Race,
  buildings: number[],
  heroes: Heroes,
  paths: Paths = noPaths,
  crafts: Crafts = noCrafts,
  prodBP = BP,
  pace: Pace = tablePace,
): number {
  return (
    baseRate(race, buildings, heroes, paths, crafts, prodBP, pace) -
    baseRate(race, [], heroes, paths, crafts, prodBP, pace)
  );
}

/** What a multiplier in BP adds to a production of `rate` MG/s: what Overtime or Overdrive adds to the buildings' mining. */
export const extraFrom = (rate: number, multiplierBP: number) => mulDiv(rate, multiplierBP - BP, BP);

/** What a craft would add to a player's production now, in MG per second: 0 for the Reinforced Strongboxes, or once bought. */
export function craftGain(
  craft: Craft | number,
  race: Race,
  buildings: number[],
  heroes: Heroes,
  paths: Paths,
  crafts: Crafts,
  pace: Pace = tablePace,
): number {
  if (craft < 0 || craft >= NumCrafts) fail("unknown craft");
  if (craft === Craft.ReinforcedStrongboxes || (crafts[craft] ?? 0) > 0) return 0;
  const withCraft = [...crafts];
  withCraft[craft] = 1;
  return (
    baseRate(race, buildings, heroes, paths, withCraft, BP, pace) -
    baseRate(race, buildings, heroes, paths, crafts, BP, pace)
  );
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
  pace: Pace = tablePace,
): { building: number; loss: number } {
  const active = (building: Building) => Math.max(0, (buildings[building] ?? 0) - (disabled[building] ?? 0));
  let raw = 0;
  for (const building of mines) raw += output(building, active(building), paths, crafts, pace);
  let best = -1;
  let bestDrop = 0;
  for (const building of mines) {
    const count = active(building);
    if (count === 0) continue;
    const drop = output(building, count, paths, crafts, pace) - output(building, count - 1, paths, crafts, pace);
    if (drop >= bestDrop) {
      best = building;
      bestDrop = drop;
    }
  }
  if (best < 0) return { building: -1, loss: 0 };
  return {
    building: best,
    loss: rateFrom(race, modded(raw, prodBP), heroes) - rateFrom(race, modded(raw - bestDrop, prodBP), heroes),
  };
}

/** A production of `base` MG/s at `at`, with the effects that work then; never below 0. */
export function rateAt(base: number, effects: Effect[], at: number): number {
  let rate = base;
  for (const effect of effects) {
    if (effect.start <= at && at < effect.end) rate += effect.delta;
  }
  return Math.max(0, rate);
}

/** The total production in MG between `from` and `to`, segment by segment. */
export function produced(base: number, effects: Effect[], from: number, to: number): number {
  if (to <= from) return 0;
  const cuts = [from, to];
  for (const effect of effects) {
    if (effect.start > from && effect.start < to) cuts.push(effect.start);
    if (effect.end > from && effect.end < to) cuts.push(effect.end);
  }
  cuts.sort((first, second) => first - second);
  let total = 0;
  for (let i = 0; i + 1 < cuts.length; i++) {
    const segmentStart = cuts[i]!;
    const segmentEnd = cuts[i + 1]!;
    if (segmentStart === segmentEnd) continue;
    total += rateAt(base, effects, segmentStart) * (segmentEnd - segmentStart);
  }
  return total;
}

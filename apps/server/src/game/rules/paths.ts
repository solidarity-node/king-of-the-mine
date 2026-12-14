// The paths at the forks: at the Prospectors' first milestone (10, or 7 in
// a 3-minute match), Pickaxe level 3 and Instinct level 2, a player takes one
// of two paths for good.

import { Building, Fork, MG, Upgrade } from "@kingofthemine/core";
import { milestoneCountsOf } from "./milestones.ts";
import { fail, type Pace } from "./units.ts";

/** The path a player took at each fork, by Fork: 0 before the pick, then 1 or 2. */
export type Paths = readonly number[];
export const NumForks = 3;
export const noPaths: Paths = new Array<number>(NumForks).fill(0);

/** Deep Veins (Prospectors, path 1): Prospectors mine 50 % more. */
export const deepVeinsBP = 15000;
/** Cheap Picks (Prospectors, path 2): Prospectors and Mine Shafts cost 35 % less. */
export const cheapPicksBP = 6500;
/** Golden Pick (Pickaxe, path 1): half a gem more per tap, a Pickaxe level for free. */
export const goldenPick = MG / 2;
/** Steady Hand (Pickaxe, path 2): taps mine 20 % more. */
export const steadyHandBP = 12000;
/** Sharp Instinct (Instinct, path 1): each Instinct level gives 3.75 % of the buildings' mining per tap, not 3 %. */
export const sharpInstinctShareBP = 375;
/** Final Rush (Instinct, path 2): in the last FinalRushSeconds of the match, taps mine twice as much. */
export const finalRushBP = 20000;
export const FinalRushSeconds = 30;

/** Whether a player with these buildings and upgrades has reached a fork at this pace: the Prospectors' first milestone, Pickaxe level 3, Instinct level 2. */
export function forkReached(
  fork: Fork | number,
  buildings: readonly number[],
  upgrades: readonly number[],
  pace: Pace,
): boolean {
  if (fork === Fork.Prospectors) {
    return (buildings[Building.Prospector] ?? 0) >= milestoneCountsOf(Building.Prospector, pace)[0]!;
  }
  if (fork === Fork.Pickaxe) return (upgrades[Upgrade.Pickaxe] ?? 0) >= 3;
  if (fork === Fork.Instinct) return (upgrades[Upgrade.Instinct] ?? 0) >= 2;
  return fail("unknown fork");
}

/** Whether these paths took `path` at a fork. */
export const took = (paths: Paths, fork: Fork, path: number) => (paths[fork] ?? 0) === path;

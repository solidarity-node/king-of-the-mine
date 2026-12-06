// Milestones: a kind of mine mines twice as much at
// 10 copies, then again at 25 and at 50.

import { Building } from "@kingofthemine/core";
import { BP, fail, mulDiv } from "./units.ts";

/** The copies of a building at which it mines more. */
export const milestoneCounts: readonly number[] = [10, 25, 50];

/** What each milestone multiplies a building's mining by, in BP: ×2. */
export const MilestoneBP = 20000;

const hasMilestones = (building: Building) => building >= Building.Prospector && building <= Building.CrystalForge;

/** What `count` copies of a building mine for each milestone reached: ×1, then ×2, ×4, ×8. */
export function milestone(building: Building, count: number): number {
  if (count < 0) fail("negative building count");
  let multiplier = 1;
  if (!hasMilestones(building)) return multiplier;
  for (const milestoneCount of milestoneCounts) {
    if (count >= milestoneCount) multiplier = mulDiv(multiplier, MilestoneBP, BP);
  }
  return multiplier;
}

/** The count of a building at the next milestone after `count` copies; 0 when none is left. */
export function nextMilestone(building: Building, count: number): number {
  if (!hasMilestones(building)) return 0;
  for (const milestoneCount of milestoneCounts) {
    if (count < milestoneCount) return milestoneCount;
  }
  return 0;
}

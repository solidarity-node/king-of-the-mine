// Milestones: a kind of mine mines twice as much at
// 10 copies, then again at 25 and at 50; in a 3-minute match, Prospectors
// reach their first one at 7.

import { Building, Length } from "@kingofthemine/core";
import { BP, fail, mulDiv, type Pace } from "./units.ts";

/** The copies of a building at which it mines more. */
export const milestoneCounts: readonly number[] = [10, 25, 50];

/**
 * In a 3-minute match, Prospectors reach their first milestone at 7
 * copies: at 10, a person who buys the best deal of the moment got there
 * in a third of the matches, a beginner never (measured with the
 * simulator's people).
 */
export const shortProspectorMilestone = 7;

/** What each milestone multiplies a building's mining by, in BP: ×2. */
export const MilestoneBP = 20000;

const hasMilestones = (building: Building) => building >= Building.Prospector && building <= Building.CrystalForge;

/** The counts at which a building mines more at this pace; none for the buildings without milestones. */
export function milestoneCountsOf(building: Building, pace: Pace): readonly number[] {
  if (!hasMilestones(building)) return [];
  if (building === Building.Prospector && pace === Length.Short) {
    return [shortProspectorMilestone, ...milestoneCounts.slice(1)];
  }
  return milestoneCounts;
}

/** What `count` copies of a building mine for each milestone reached: ×1, then ×2, ×4, ×8. */
export function milestone(building: Building, count: number, pace: Pace): number {
  if (count < 0) fail("negative building count");
  let multiplier = 1;
  for (const milestoneCount of milestoneCountsOf(building, pace)) {
    if (count >= milestoneCount) multiplier = mulDiv(multiplier, MilestoneBP, BP);
  }
  return multiplier;
}

/** The count of a building at the next milestone after `count` copies; 0 when none is left. */
export function nextMilestone(building: Building, count: number, pace: Pace): number {
  for (const milestoneCount of milestoneCountsOf(building, pace)) {
    if (count < milestoneCount) return milestoneCount;
  }
  return 0;
}

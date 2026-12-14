// The numbers of How to play, read from these rules
// so that the page never says what they no longer do. The accounts' numbers
// (the ranked level, the titles, the names, the starting rating) are added
// by the route, from their own modules.

import { Building, type HelpFacts, Length, Race } from "@kingofthemine/core";
import { buildingSpecs, lengthPrice } from "./buildings.ts";
import { MaxHeroes } from "./heroes.ts";
import { MilestoneBP, milestoneCounts, milestoneCountsOf } from "./milestones.ts";
import { racePerks } from "./races.ts";
import { MaxTapsPerSecond } from "./taps.ts";
import { trollOffsets } from "./trolls.ts";
import { AllLengths, offeredLengths, secondsOf } from "./units.ts";
import { workshopOpen } from "./workshop.ts";

/** The game's part of How to play: everything but the accounts' numbers. */
export type GameHelpFacts = Omit<HelpFacts, "rankedLevel" | "titles" | "names" | "startingRating">;

/** The numbers the How to play cards show, read from these rules. */
export function helpFacts(): GameHelpFacts {
  return {
    lengths: offeredLengths.map(secondsOf),
    seconds: AllLengths.map(secondsOf),
    tapsPerSecond: MaxTapsPerSecond,
    maxHeroes: MaxHeroes,
    milestones: [...milestoneCounts],
    prospectorMilestones: offeredLengths.map((length) => milestoneCountsOf(Building.Prospector, length)[0]!),
    milestoneBP: MilestoneBP,
    buildings: [Building.Burrow, Building.Prospector, Building.MineShaft, Building.CrystalForge].map((building) => ({
      building,
      cost: buildingSpecs[building]!.baseCost,
      costs: offeredLengths.map((length) => lengthPrice(length, buildingSpecs[building]!.baseCost)),
      rate: buildingSpecs[building]!.rate,
    })),
    trollsPerMatch: trollOffsets(Length.Short).length,
    offered: [...offeredLengths],
    workshopLengths: AllLengths.filter(workshopOpen),
    races: [Race.Gnome, Race.Goblin, Race.Dwarf, Race.Sprite].map((race) => ({ race, perks: racePerks(race) })),
  };
}

import { describe, expect, test } from "vitest";
import { Building, Race } from "@kingofthemine/core";
import {
  MaxClicksPerSecond,
  MaxHeroes,
  buildingCost,
  helpFacts,
  offeredLengths,
  secondsOf,
} from "../../src/game/rules.ts";

describe("the numbers of How to play", () => {
  test("come from the rules", () => {
    const f = helpFacts();
    expect(f.lengths).toEqual(offeredLengths.map(secondsOf));
    expect(f.tapsPerSecond).toBe(MaxClicksPerSecond);
    expect(f.maxHeroes).toBe(MaxHeroes);
    expect(f.milestones).toEqual([10, 25, 50]);
    expect(f.trollsPerMatch).toBe(2);
    expect(f.buildings.map((b) => b.building)).toEqual([
      Building.Burrow,
      Building.Prospector,
      Building.MineShaft,
      Building.CrystalForge,
    ]);
    // The price of a first Prospector for a race without a price change, and no hero.
    expect(f.buildings[1]!.cost).toBe(buildingCost(Building.Prospector, 0, Race.Gnome, [0, 0, 0, 0, 0, 0]));
    // And in each length offered: 40 % in 3 minutes, 80 % in 5.
    expect(f.buildings.map((b) => b.costs)).toEqual([
      [0, 0],
      [24_000, 48_000],
      [160_000, 320_000],
      [1_200_000, 2_400_000],
    ]);
  });
});

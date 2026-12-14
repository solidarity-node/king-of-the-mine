import { describe, expect, test } from "vitest";
import { Building, Length, MG, Race } from "@kingofthemine/core";
import { buildingCost, helpFacts } from "../../src/game/rules.ts";

describe("the numbers of How to play", () => {
  test("come from the rules", () => {
    const facts = helpFacts();
    // The values of the rules, written out: matches of 3 and 5 minutes, 6 taps a second, 3 heroes at most.
    expect(facts.lengths).toEqual([180, 300]);
    expect(facts.tapsPerSecond).toBe(6);
    expect(facts.maxHeroes).toBe(3);
    expect(facts.milestones).toEqual([10, 25, 50]);
    // The Prospectors reach their first one at 7 in 3 minutes, 10 in 5.
    expect(facts.prospectorMilestones).toEqual([7, 10]);
    expect(facts.milestoneBP).toBe(20_000);
    expect(facts.trollsPerMatch).toBe(2);
    expect(facts.buildings.map((building) => building.building)).toEqual([
      Building.Burrow,
      Building.Prospector,
      Building.MineShaft,
      Building.CrystalForge,
    ]);
    // The price of a first Prospector for a race without a price change, and no hero.
    expect(facts.buildings[1]!.cost).toBe(60 * MG);
    expect(buildingCost(Building.Prospector, 0, Race.Gnome, [0, 0, 0, 0, 0, 0])).toBe(60 * MG);
    // And in each length offered: 30 % in 3 minutes, 60 % in 5.
    expect(facts.buildings.map((building) => building.costs)).toEqual([
      [0, 0],
      [18_000, 36_000],
      [120_000, 240_000],
      [900_000, 1_800_000],
    ]);
    // The long length stays closed while there are few players.
    expect(facts.offered).toEqual([Length.Short, Length.Medium]);
  });

  test("the races' perks are worded from the values the rules apply", () => {
    const perks = Object.fromEntries(helpFacts().races.map((entry) => [entry.race, entry.perks]));
    expect(perks[Race.Gnome]).toBe("Buildings mine 3 % more. Attacks cost 25 % more.");
    expect(perks[Race.Goblin]).toBe(
      "Raids steal 50 % more, attacks land 30 % sooner, thieves reach the bridge 8 % sooner, and the Quake costs 50 % less.",
    );
    expect(perks[Race.Dwarf]).toBe("Strongboxes protect 20 % more. Taps on intruders count 30 % more.");
    expect(perks[Race.Sprite]).toBe("Taps give 6.5 % more. Buildings cost 7 % more.");
  });
});

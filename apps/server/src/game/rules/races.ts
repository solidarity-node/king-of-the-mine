// What each race does differently, in basis points,
// and the words of the app's race cards, written from these values.

import { Race } from "@kingofthemine/core";
import { BP, fail } from "./units.ts";

/** Crystal Growers (Gnomes): +3 % production from buildings, the Burrow excluded. */
export const gnomeBuildingRateBP = 10300;
/** Crystal Growers: attacks cost 25 % more. */
export const gnomeAttackCostBP = 12500;

/** Gem Slimes (Goblins): their total production is unchanged. */
export const goblinRateBP = 10000;
/** Gem Slimes: raids steal 50 % more. */
export const goblinRaidLootBP = 15000;
/** Gem Slimes: attacks land 30 % sooner. */
export const goblinTravelBP = 7000;
/** Gem Slimes: thieves reach the bridge 8 % sooner. */
export const goblinThievesBP = 9200;
/** Gem Slimes: the Quake costs half. */
export const goblinQuakeCostBP = 5000;

/** Rock Golems (Dwarves): Strongboxes protect 20 % more. */
export const dwarfStrongboxBP = 12000;
/** Rock Golems: taps on intruders count 30 % more. */
export const dwarfTapBP = 13000;
/** Rock Golems: taps on the crystal mine as much as anyone's. */
export const dwarfTapGainBP = 10000;

/** Spark Wisps (Sprites): taps mine 6.5 % more. */
export const spriteTapGainBP = 10650;
/** Spark Wisps: buildings cost 7 % more. */
export const spriteBuildingCostBP = 10700;

/** A share in basis points as a percent, with one decimal when it is not whole: 650 → "6.5 %". */
const percentOf = (shareBP: number) => `${shareBP % 100 === 0 ? shareBP / 100 : (shareBP / 100).toFixed(1)} %`;
/** How much more a multiplier above BP gives, and how much less one below BP. */
const more = (multiplierBP: number) => percentOf(multiplierBP - BP);
const less = (multiplierBP: number) => percentOf(BP - multiplierBP);

/** What a race does differently, in the words of the app's race cards, from the values above. */
export function racePerks(race: Race): string {
  switch (race) {
    case Race.Gnome:
      return `Buildings mine ${more(gnomeBuildingRateBP)} more. Attacks cost ${more(gnomeAttackCostBP)} more.`;
    case Race.Goblin:
      return (
        `Raids steal ${more(goblinRaidLootBP)} more, attacks land ${less(goblinTravelBP)} sooner, ` +
        `thieves reach the bridge ${less(goblinThievesBP)} sooner, and the Quake costs ${less(goblinQuakeCostBP)} less.`
      );
    case Race.Dwarf:
      return `Strongboxes protect ${more(dwarfStrongboxBP)} more. Taps on intruders count ${more(dwarfTapBP)} more.`;
    case Race.Sprite:
      return `Taps give ${more(spriteTapGainBP)} more. Buildings cost ${more(spriteBuildingCostBP)} more.`;
    default:
      return fail("unknown race");
  }
}

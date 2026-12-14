// What each level unlocks: the races, the heroes,
// the avatars, the ranked matches and the first name. The game server checks
// them when a player joins a match, plays a hero or saves their card; the
// chain checks the avatars, the ranked level and the first name again on its
// side (game/v2).

import { Race } from "@kingofthemine/core";

/** The level that unlocks each race, by Race. */
export const raceLevels: number[] = [1, 1, 3, 5];
/** The level a signed-in player needs for a ranked match: the same as rankedLevel in game/v2, which checks it on chain. */
export const rankedLevel = 5;
/** The level a signed-in player reaches before choosing their first name: the ranked level, as NameLevel in game/v2 (names.gno), which checks it on chain. */
export const nameLevel = rankedLevel;
/** The level that unlocks each hero, by Hero. */
export const heroLevels: number[] = [1, 2, 1, 4, 1, 5];
/**
 * The level that unlocks each avatar, by its number (avatarArt in
 * packages/core). The chain checks it when a player saves an avatar
 * (the level column of the avatars table in game/v2, avatars.gno): change both together.
 */
export const avatarLevels: number[] = [1, 1, 3, 5, 1, 2, 1, 4, 1, 5, 10, 25, 50, 100];

/** The name of each race, as the game shows it. */
export const raceNames: Record<Race, string> = {
  [Race.Gnome]: "Crystal Growers",
  [Race.Goblin]: "Gem Slimes",
  [Race.Dwarf]: "Rock Golems",
  [Race.Sprite]: "Spark Wisps",
};

/** Why a player of this level cannot play a race, or null. */
export function raceLocked(level: number, race: number): string | null {
  const need = raceLevels[race];
  if (need === undefined || level >= need) return null;
  return `reach level ${need} to play the ${raceNames[race as Race]}`;
}

/** The level each hero needs that a player of this level lacks, 0 for the heroes unlocked. */
export function heroLocks(level: number): number[] {
  return heroLevels.map((need) => (level >= need ? 0 : need));
}

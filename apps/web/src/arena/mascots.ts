// Which character stands for each race, without three.js: the shop's stage
// and the arena's state read it before the 3D loads.

/** The races' mascots, the cave folk, then the heroes. */
export type CharacterKind =
  | "grower"
  | "slime"
  | "golem"
  | "wisps"
  | "foreman"
  | "engineer"
  | "ratTamer"
  | "pilferer"
  | "sentinel"
  | "ferretBreeder";

/** The heroes, the characters that wear an outfit of the shop. */
export type HeroKind = Exclude<CharacterKind, "grower" | "slime" | "golem" | "wisps">;

/** The mascot of each race, by its number. */
export const raceMiner: readonly CharacterKind[] = ["grower", "slime", "golem", "wisps"];

/** A race's mascot; a Crystal Grower's for a race the app does not know. */
export const minerOf = (race: number): CharacterKind => raceMiner[race] ?? "grower";

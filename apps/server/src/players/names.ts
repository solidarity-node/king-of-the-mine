// Player names and ratings as r/players keeps them. The realm
// checks a name itself (ValidateName in
// players.gno) and gives a rating of DefaultElo before a player's first
// ranked match: these values are the same, for the app and for the server's
// own checks. Change both together.

/** The shortest and the longest name (MinNameLen, MaxNameLen in r/players). */
export const MinNameLength = 3;
export const MaxNameLength = 16;

/** Every character a name may use: a-z, 0-9 and _. */
export const NameCharacters = "abcdefghijklmnopqrstuvwxyz0123456789_";

/** Whether a name is one r/players accepts. */
export function validName(name: string): boolean {
  if (name.length < MinNameLength || name.length > MaxNameLength) return false;
  return [...name].every((character) => NameCharacters.includes(character));
}

/** Why a name is refused, in the words of the app. */
export const nameRule = `a name has ${MinNameLength} to ${MaxNameLength} letters, numbers or _`;

/** The rating of a player before their first ranked match in a format (DefaultElo in r/players). */
export const StartingRating = 1000;

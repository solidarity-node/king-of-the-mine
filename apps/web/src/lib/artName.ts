// The names of the game's drawings that come from the server as plain
// strings (a challenge's or an achievement's art): checked against core's
// art, with a fallback for a drawing this version of the app does not have.
import { artSvg, type ArtName } from "@kingofthemine/core";

/** Whether `name` is one of the game's drawings. */
export const isArtName = (name: string): name is ArtName => Object.hasOwn(artSvg, name);

/** The drawing `name` names, or `fallback` when the app does not have it (a server newer than the app). */
export const artOr = (name: string, fallback: ArtName = "gem"): ArtName => (isArtName(name) ? name : fallback);

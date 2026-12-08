// The words of the welcome page: the slogan and the hook, how a match goes,
// and when each race unlocks. The titles to earn are the server's
// (HelpFacts.titles).
import type { ArtName } from "@kingofthemine/core";

/** The game's slogan, under its name. */
export const slogan = "Dig fast. Steal faster.";

/** The line under the face-off that makes you want to play. */
export const hook = "Become the best miner: pick your strategy, outsmart every rival.";

/** How a match goes, in four steps. */
export const steps: ReadonlyArray<{ art: ArtName; title: string; text: string }> = [
  { art: "gem", title: "Mine", text: "Tap the crystal: every tap is a gem." },
  {
    art: "prospector",
    title: "Build",
    text: "Buy mines that dig gems every second. Spend wisely: what you hold is your score.",
  },
  {
    art: "raid",
    title: "Raid and guard",
    text: "Steal their gems, send rats or rocks into their mine. When they strike back, tap the intruders to chase them out.",
  },
  { art: "strongbox", title: "Win", text: "When the clock hits 0:00, the biggest hoard wins." },
];

/** When a race unlocks, for a player at `level`: "from the start", "🔒 level 8" or "unlocked at 8". */
export function unlockText(need: number, level: number): string {
  if (need <= 1) return "from the start";
  if (level < need) return `🔒 level ${need}`;
  return `unlocked at ${need}`;
}

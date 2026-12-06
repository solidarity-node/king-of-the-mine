// The words of the welcome page: how a match goes,
// the titles to earn, and when each race unlocks.
import type { ArtName } from "@kingofthemine/core";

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

/** The titles a player earns with their level. */
export const titles = [
  { name: "Tunneler", level: 10 },
  { name: "Gem Hunter", level: 25 },
  { name: "Gem Baron", level: 50 },
  { name: "Mountain King", level: 100 },
];

/** When a race unlocks, for a player at `level`: "from the start", "🔒 level 8" or "unlocked at 8". */
export function unlockText(need: number, level: number): string {
  if (need <= 1) return "from the start";
  if (level < need) return `🔒 level ${need}`;
  return `unlocked at ${need}`;
}

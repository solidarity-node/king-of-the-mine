// The words of the home page: the state of a match, the hints under each
// choice, the story's progress, and what the big button says.
import {
  BotLevel,
  Format,
  Length,
  type CampaignView,
  type ChallengesView,
  type LevelDef,
  type PlayerMatch,
  type Status,
} from "@kingofthemine/core";

/** The lengths offered on the home page: the long one stays closed while there are few players. */
export const lengths = [Length.Short, Length.Medium];

export const statusText: Record<Status, string> = {
  lobby: "waiting for players",
  starting: "about to start",
  running: "running",
  ended: "counting the gems",
  settled: "finished",
  cancelled: "closed",
};

/** Whether a match of the player still goes on: they can get back to it. */
export const unfinished = (match: PlayerMatch) => match.status !== "settled" && match.status !== "cancelled";

/** What each length means, under its choice. */
export const lengthHints: Record<number, string> = {
  [Length.Short]: "Quick: attacks pay off early",
  [Length.Medium]: "Time to grow your mines",
  [Length.Long]: "A long war of economies",
};

export const botLevelNames = ["Easy", "Normal", "Hard"];

/** What each bots' level means, under its choice. */
export const botHints: Record<number, string> = {
  [BotLevel.Easy]: "They tap slowly and rarely attack",
  [BotLevel.Normal]: "A fair fight",
  [BotLevel.Hard]: "They play like a strong player",
};

/** A format's name on its button: "1 vs 1", "2 vs 2". */
export const playersName = (format: Format) => (format === Format.Duel ? "1 vs 1" : "2 vs 2");

/** Who plays with and against the player, under the format's choice. */
export function formatHint(format: Format, bots: boolean): string {
  if (format === Format.Duel) return bots ? "You against one bot" : "You against one player";
  return bots ? "You and a bot against two bots" : "With a teammate: your gems add up";
}

/** Where the player is in the story: the stars won, the stars there are, and the next level to clear (null once all are). */
export interface StoryProgress {
  stars: number;
  of: number;
  next: LevelDef | null;
}

export function storyProgress(story: CampaignView): StoryProgress {
  return {
    stars: story.best.reduce((a, b) => a + b, 0),
    of: story.levels.length * 3,
    next: story.levels.find((_, i) => (story.best[i] ?? 0) === 0) ?? null,
  };
}

/** The story's line under its button, once the next level has none of its own. */
export function storyLine(progress: StoryProgress | null): string {
  if (!progress) return "The descent into the mine";
  const stars = `★ ${progress.stars}/${progress.of}`;
  if (progress.next) return `Level ${progress.next.n} · ${progress.next.name} · ${stars}`;
  return `Every level cleared · ${stars}`;
}

/** Whether the player's next Online match is ranked, and if not, why. */
export function rankedBadge(rankedNow: boolean, signedIn: boolean, rankedLevel: number): string {
  if (rankedNow) return "● Ranked";
  if (signedIn) return `Unranked until level ${rankedLevel}`;
  return `Unranked · sign in, ranked from level ${rankedLevel}`;
}

/** The big button's words: the race's lock, the move on its way, or what it starts. */
export function playLabel(lock: number, busy: boolean, bots: boolean): string {
  if (lock) return `Unlocks at level ${lock}`;
  if (busy) return bots ? "Finding bots…" : "Joining the queue…";
  return bots ? "Play vs bots" : "Find a player";
}

/** The line of the challenges' sign: the chest, all done, or the streak and a nudge. */
export function boardNote(view: ChallengesView, done: number): string {
  if (view.chest.ready && !view.chest.opened) return "The chest is ready to open!";
  if (done === 3) return "All done today";
  const days = view.streak.days;
  const streak = days > 0 ? `${days} ${days === 1 ? "day" : "days"} in a row · ` : "";
  return `${streak}tap to see them`;
}

// The words of the end of a match: who won, by how much, and the rating won
// or lost. Everything comes from the settled match (summary, winner,
// surrenderTeam); these only say it.
import type { MatchView, PlayerProfile, SummaryPlayer } from "@kingofthemine/core";
import { gems, playerName } from "../lib/names.ts";

/** How the match ended for the reader: won, lost, drawn, or over when they did not play it. */
export type Outcome = "victory" | "defeat" | "draw" | "over";

export interface ResultWords {
  outcome: Outcome;
  /** The reader's line of the summary; undefined when they did not play. */
  mySummary: SummaryPlayer | undefined;
  /** The team shown on the left: the reader's, or the winners'. */
  myTeam: number;
  us: SummaryPlayer[];
  them: SummaryPlayer[];
  ourName: string;
  /** "Bob" or "The other team", to start a sentence. */
  theirName: string;
  title: string;
  line: string;
}

/** The gems of a side. */
export const sideScore = (players: SummaryPlayer[]) => players.reduce((sum, player) => sum + player.score, 0);

export function outcomeOf(winner: number | undefined, mySummary: SummaryPlayer | undefined): Outcome {
  if (winner === -1) return "draw";
  if (!mySummary) return "over";
  return winner === mySummary.team ? "victory" : "defeat";
}

/** The two sides, their names, and the big title with its line. */
export function resultWords(view: MatchView, myId: number | null): ResultWords {
  const summary = view.summary ?? [];
  const mySummary = summary.find((player) => player.playerId === myId);
  const outcome = outcomeOf(view.winner, mySummary);
  const myTeam = mySummary?.team ?? view.winner ?? 0;
  const us = summary.filter((player) => player.team === myTeam);
  const them = summary.filter((player) => player.team !== myTeam);
  const margin = Math.abs(sideScore(us) - sideScore(them));
  const [theirOnly] = them.length === 1 ? them : [];
  const [ourOnly] = us.length === 1 ? us : [];
  const theirName = theirOnly ? playerName(theirOnly) : "The other team";
  // "Bob" or "the other team", inside a sentence.
  const theirs = them.length === 1 ? theirName : "the other team";
  let ourName = `Team ${myTeam + 1}`;
  if (mySummary) ourName = "You";
  else if (ourOnly) ourName = playerName(ourOnly);
  const surrendered = view.surrenderTeam >= 0;

  const words = (title: string, line: string): ResultWords => ({
    outcome,
    mySummary,
    myTeam,
    us,
    them,
    ourName,
    theirName,
    title,
    line,
  });
  switch (outcome) {
    case "victory":
      if (surrendered) return words("Victory!", `${theirName} surrendered!`);
      if (margin === 0) return words("Victory!", "Same gems, but you mined more.");
      return words("Victory!", `You hoarded ${gems(margin)} more gems than ${theirs}.`);
    case "defeat":
      if (surrendered && view.surrenderTeam === myTeam) return words("Defeat", "You surrendered.");
      if (margin === 0) return words("Defeat", `Same gems, but ${theirs} mined more.`);
      return words("Defeat", `${theirName} hoarded ${gems(margin)} more gems.`);
    case "draw":
      return words("Draw", "Same gems, same mining: nobody wins.");
    case "over":
      return words(`Team ${(view.winner ?? 0) + 1} wins`, `By ${gems(margin)} gems.`);
  }
}

/** A rating change with its sign: "+12", "-8", "0". */
export const signedRating = (delta: number) => (delta > 0 ? `+${delta}` : String(delta));

/** The color of a rating change: up, down, or none. */
export function ratingTone(delta: number): "up" | "down" | "" {
  if (delta > 0) return "up";
  return delta < 0 ? "down" : "";
}

/**
 * Whether the player's profile shows the experience this match gave, so the
 * end screen can stop reading it: its experience reached the level's when
 * the match opened plus what the match gave. Nothing to wait for when either
 * is unknown.
 */
export function profileShowsResult(
  profile: Pick<PlayerProfile, "xp">,
  before: Pick<PlayerProfile, "xp"> | null,
  gained: number | undefined,
): boolean {
  if (!before || gained === undefined) return true;
  return profile.xp >= before.xp + gained;
}

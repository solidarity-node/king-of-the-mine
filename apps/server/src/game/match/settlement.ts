// The settlement of an ended match: the scores are
// frozen, the winner picked, a story level's result written, and the sha256
// of the match's journal kept as its proof. The ratings change on chain,
// with the result (results.ts).

import { createHash } from "node:crypto";
import { resolveUntil } from "./resolution.ts";
import { fail, type MatchState, type SeatState } from "./state.ts";
import { levelResult } from "./story.ts";
import { endOf, settleableAt, status } from "./time.ts";

/**
 * Freezes the scores of an ended match and picks the winner: the richer
 * team, or the one that produced more on a tie. `journal` is the match's
 * journal of moves (Games keeps it), whose sha256 becomes the proof.
 */
export function settleMatch(match: MatchState, now: number, journal: readonly string[] = []) {
  if (match.settled) return;
  if (status(match, now) !== "ended") fail("the match has not ended");
  if (now < settleableAt(match)) fail("the last mined gems may still arrive; settle in a few seconds");
  resolveUntil(match, endOf(match));
  const score = [0, 0];
  const produced = [0, 0];
  for (const seat of match.seats) {
    score[seat.team]! += seat.stock;
    produced[seat.team]! += seat.produced;
  }
  match.winner = winnerOf(match.surrenderTeam, score, produced);
  match.summary = match.seats.map((seat) => ({
    playerId: seat.playerId,
    name: seat.name,
    team: seat.team,
    race: seat.race,
    score: seat.stock,
    produced: seat.produced,
    eloDelta: 0,
  }));
  match.events = [];
  if (match.level) match.level.result = levelResult(match);
  match.settled = true;
  match.proof = journalProof(journal);
}

/** The proof of a match: the sha256, in hex, of its journal's lines joined by line breaks. */
export function journalProof(journal: readonly string[]): string {
  return createHash("sha256").update(journal.join("\n")).digest("hex");
}

/** Whether the seat's team won the settled match: no team wins a draw. */
export const hasWon = (match: MatchState, seat: SeatState) => match.winner >= 0 && seat.team === match.winner;

/** The winning team: the other one if a team surrendered, then the higher score, then the higher production; -1 for a draw. */
function winnerOf(surrenderTeam: number, score: number[], produced: number[]): number {
  if (surrenderTeam >= 0) return 1 - surrenderTeam;
  if (score[0]! > score[1]!) return 0;
  if (score[1]! > score[0]!) return 1;
  if (produced[0]! > produced[1]!) return 0;
  if (produced[1]! > produced[0]!) return 1;
  return -1;
}

// The settlement of an ended match: the scores are
// frozen, the winner picked, a story level's result written, and the sha256
// of the match's journal kept as its proof. The ratings change on chain,
// with the result (results.ts).

import { createHash } from "node:crypto";
import { resolveUntil } from "./resolution.ts";
import { fail, type MatchState } from "./state.ts";
import { levelResult } from "./story.ts";
import { end, settleableAt, status } from "./time.ts";

/** Freezes the scores of an ended match and picks the winner: the richer team, or the one that produced more on a tie. */
export function settle(m: MatchState, t: number) {
  if (m.settled) return;
  if (status(m, t) !== "ended") fail("the match has not ended");
  if (t < settleableAt(m)) fail("the last mined gems may still arrive; settle in a few seconds");
  resolveUntil(m, end(m));
  const score = [0, 0];
  const produced = [0, 0];
  for (const s of m.seats) {
    score[s.team]! += s.stock;
    produced[s.team]! += s.produced;
  }
  m.winner = winnerOf(m.forfeitTeam, score, produced);
  m.summary = m.seats.map((s) => ({
    playerId: s.playerId,
    name: s.name,
    team: s.team,
    race: s.race,
    score: s.stock,
    produced: s.produced,
    eloDelta: 0,
  }));
  m.events = [];
  if (m.level) m.level.result = levelResult(m);
  m.settled = true;
  m.proof = createHash("sha256")
    .update((m.journal ?? []).join("\n"))
    .digest("hex");
}

/** The winning team: the other one if a team surrendered, then the higher score, then the higher production; -1 for a draw. */
function winnerOf(forfeitTeam: number, score: number[], produced: number[]): number {
  if (forfeitTeam >= 0) return 1 - forfeitTeam;
  if (score[0]! > score[1]!) return 0;
  if (score[1]! > score[0]!) return 1;
  if (produced[0]! > produced[1]!) return 0;
  if (produced[1]! > produced[0]!) return 1;
  return -1;
}

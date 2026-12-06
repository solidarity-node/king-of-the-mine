// The journal of each match: every move applied, in
// order, one line each. Its sha256 goes on chain with the result, as the
// match's proof. Kept out of the match state, which is copied on every move
// and every read, while a journal holds up to maxJournalLines lines.

import type { Move } from "@kingofthemine/core";

/** Lines a journal keeps at most: far more than a 15-minute match plays. */
const maxJournalLines = 100_000;

export class MatchJournals {
  private readonly linesByMatch = new Map<number, string[]>();

  /** The journal of a match, as read back from a save. */
  restore(matchId: number, lines: string[]) {
    this.linesByMatch.set(matchId, lines);
  }

  /** Writes the moves a seat played at `now`; emotes stay out of the proof. */
  append(matchId: number, now: number, seatIndex: number, moves: readonly Move[]) {
    let lines = this.linesByMatch.get(matchId);
    if (!lines) {
      lines = [];
      this.linesByMatch.set(matchId, lines);
    }
    for (const move of moves) {
      if (move.kind !== "emote" && lines.length < maxJournalLines) {
        lines.push(`${now} ${seatIndex} ${JSON.stringify(move)}`);
      }
    }
  }

  /** The lines of a match's journal; empty when it has none. */
  linesOf(matchId: number): readonly string[] {
    return this.linesByMatch.get(matchId) ?? [];
  }

  /** The journal to save with a match, or undefined when it has none. */
  savedWith(matchId: number): string[] | undefined {
    return this.linesByMatch.get(matchId);
  }

  forget(matchId: number) {
    this.linesByMatch.delete(matchId);
  }
}

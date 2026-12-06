// The sweep: every 2 seconds the referee settles
// the matches whose last mined gems can no longer arrive, and forgets the
// old ones. Each match is settled on its own, all or nothing: one that the
// rules cannot settle stays as it was, and never stops the others.

import * as MatchEngine from "../match.ts";

/** Settled and cancelled matches are forgotten after a week; their results stay on chain. */
const keepForSeconds = 7 * 24 * 3600;

/** Whether a match has ended and its last mined gems can no longer arrive. */
export function readyToSettle(match: MatchEngine.MatchState, now: number): boolean {
  return MatchEngine.status(match, now) === "ended" && now >= MatchEngine.settleableAt(match);
}

/** Whether the result of a settled match goes on chain: only a match of ranked players found by the queue. */
export function goesOnChain(match: MatchEngine.MatchState): boolean {
  return !!match.onChain && !match.level && match.seats.every((seat) => !seat.bot);
}

/** Whether a match that is over can be forgotten: a week after it ended, or after its lobby closed. */
export function forgettable(match: MatchEngine.MatchState, now: number): boolean {
  const matchStatus = MatchEngine.status(match, now);
  if (matchStatus !== "settled" && matchStatus !== "cancelled") return false;
  const since = match.settled ? MatchEngine.endOf(match) : match.lobbyDeadline;
  return now - since > keepForSeconds;
}

/** Puts back in `match` what it held when `backup` was copied, keeping the object the registry holds. */
export function restore(match: MatchEngine.MatchState, backup: MatchEngine.MatchState) {
  for (const key of Object.keys(match)) Reflect.deleteProperty(match, key);
  Object.assign(match, backup);
}

/**
 * Settles a match, all or nothing: when the rules throw, the match is left
 * as it was and the error is returned, for the log; null once settled.
 */
export function settleAllOrNothing(
  match: MatchEngine.MatchState,
  now: number,
  journal: readonly string[],
): unknown | null {
  const backup = structuredClone(match);
  try {
    MatchEngine.settleMatch(match, now, journal);
    return null;
  } catch (error) {
    restore(match, backup);
    return error;
  }
}

import type { MatchView, SeatView } from "./types.ts";

/**
 * The stock of a seat at time t (Unix seconds, fractional allowed), in MG,
 * extrapolated from the last read: stock + rate × (t − now), until
 * nextChangeAt. Past nextChangeAt the app should read the match again.
 */
export function stockAt(view: MatchView, seat: SeatView, t: number): number {
  const until = Math.min(Math.max(t, view.now), seat.nextChangeAt || t);
  return Math.floor(seat.stock + seat.rate * (until - view.now));
}

/** Whether a read is stale: some value changed since, beyond the rates. */
export function needsRefresh(view: MatchView, t: number): boolean {
  const next = Math.min(...(view.players ?? []).map((s) => s.nextChangeAt || Infinity));
  return t >= next;
}

/** Seconds left before a time, never negative. */
export function secondsUntil(at: number, t: number): number {
  return Math.max(0, Math.ceil(at - t));
}

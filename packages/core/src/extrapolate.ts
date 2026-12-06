import type { IntrusionView, MatchView, SeatView } from "./types.ts";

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

/** The intrusions in seat `seat`'s mine at t that still have intruders in it. */
export function intrusionsIn(view: MatchView, seat: number, t: number): IntrusionView[] {
  return (view.intrusions ?? []).filter(
    (x) => x.to === seat && x.overAt === 0 && t < x.until && x.health.some((h) => h > 0),
  );
}

/**
 * The intruder to tap first in seat `seat`'s mine at t: the first one still
 * there, in the order the server ranked the intrusions (urgency).
 */
export function nextToChase(view: MatchView, seat: number, t: number): { x: IntrusionView; i: number } | null {
  const ranked = intrusionsIn(view, seat, t).sort((a, b) => a.urgency - b.urgency);
  for (const x of ranked) {
    const i = x.health.findIndex((h) => h > 0);
    if (i >= 0) return { x, i };
  }
  return null;
}

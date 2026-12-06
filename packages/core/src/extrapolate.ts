import type { IntrusionView, MatchView, SeatView, TrollView } from "./types.ts";

/**
 * The stock of a seat at time t (Unix seconds, fractional allowed), in MG,
 * extrapolated from the last read: stock + rate × (t − now), until
 * nextChangeAt. Past nextChangeAt the app should read the match again.
 */
export function stockAt(view: MatchView, seat: SeatView, t: number): number {
  const until = Math.min(Math.max(t, view.now), seat.nextChangeAt || t);
  return Math.floor(seat.stock + seat.rate * (until - view.now));
}

/** The intrusions in seat `seat`'s mine at t that still have intruders in it. */
export function intrusionsIn(view: MatchView, seat: number, t: number): IntrusionView[] {
  return (view.intrusions ?? []).filter(
    (x) => x.to === seat && x.overAt === 0 && t < x.until && x.health.some((h) => h > 0),
  );
}

/**
 * The intruder to tap first in seat `seat`'s mine at t: the first one still
 * there (its index in `intrusion`), in the order the server ranked the
 * intrusions (urgency).
 */
export function nextToChase(
  view: MatchView,
  seat: number,
  t: number,
): { intrusion: IntrusionView; intruder: number } | null {
  const ranked = intrusionsIn(view, seat, t).sort((a, b) => a.urgency - b.urgency);
  for (const intrusion of ranked) {
    const intruder = intrusion.health.findIndex((health) => health > 0);
    if (intruder >= 0) return { intrusion, intruder };
  }
  return null;
}

/** The troll standing in the tunnel at t, if any: out, not knocked out, not gone. */
export const trollAt = (view: MatchView, t: number): TrollView | null =>
  view.trolls?.find((troll) => !troll.over && troll.hp > 0 && troll.at <= t && t < troll.until) ?? null;

/** The taps an intruder of `health` still takes from a player whose taps take `tapPower` each (both from the view). */
export const tapsToClear = (health: number, tapPower: number): number =>
  health <= 0 ? 0 : Math.ceil(health / Math.max(1, tapPower));

/**
 * The milliseconds of clicking in a seat's bank at t, extrapolated
 * from the last read: the bank fills one millisecond a millisecond from the
 * start, up to the view's mineWindow, and a save empties it (minedAt).
 */
export function mineBankAt(view: MatchView, seat: SeatView, t: number): number {
  const bank = seat.minedAt < view.startAt ? (t - view.startAt) * 1000 : seat.mineBank + (t - seat.minedAt) * 1000;
  return Math.max(0, Math.min(view.mineWindow * 1000, bank));
}

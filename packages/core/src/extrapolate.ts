import type { IntrusionView, MatchView, SeatView, TrollView } from "./types.ts";

/**
 * The stock of a seat at time `at` (Unix seconds, fractional allowed), in
 * MG, extrapolated from the last read: stock + rate × (at − now), until
 * nextChangeAt. Past nextChangeAt the app should read the match again.
 */
export function stockAt(view: MatchView, seat: SeatView, at: number): number {
  const until = Math.min(Math.max(at, view.now), seat.nextChangeAt || at);
  return Math.floor(seat.stock + seat.rate * (until - view.now));
}

/** The intrusions in seat `seat`'s mine at `at` that still have intruders in it. */
export function intrusionsIn(view: MatchView, seat: number, at: number): IntrusionView[] {
  return (view.intrusions ?? []).filter(
    (intrusion) =>
      intrusion.to === seat &&
      intrusion.overAt === 0 &&
      at < intrusion.until &&
      intrusion.health.some((health) => health > 0),
  );
}

/**
 * The intruder to tap first in seat `seat`'s mine at `at`: the first one still
 * there (its index in `intrusion`), in the order the server ranked the
 * intrusions (urgency).
 */
export function nextToChase(
  view: MatchView,
  seat: number,
  at: number,
): { intrusion: IntrusionView; intruder: number } | null {
  const ranked = intrusionsIn(view, seat, at).sort((first, second) => first.urgency - second.urgency);
  for (const intrusion of ranked) {
    const intruder = intrusion.health.findIndex((health) => health > 0);
    if (intruder >= 0) return { intrusion, intruder };
  }
  return null;
}

/** The troll standing in the tunnel at `at`, if any: out, not knocked out, not gone. */
export const trollAt = (view: MatchView, at: number): TrollView | null =>
  view.trolls?.find((troll) => !troll.over && troll.hp > 0 && troll.at <= at && at < troll.until) ?? null;

/** The taps an intruder of `health` still takes from a player whose taps take `tapPower` each (both from the view). */
export const tapsToClear = (health: number, tapPower: number): number =>
  health <= 0 ? 0 : Math.ceil(health / Math.max(1, tapPower));

/**
 * The milliseconds of clicking in a seat's bank at `at`, extrapolated
 * from the last read: the bank fills one millisecond a millisecond from the
 * start, up to the view's mineWindow, and a save empties it (minedAt).
 */
export function mineBankAt(view: MatchView, seat: SeatView, at: number): number {
  const bank = seat.minedAt < view.startAt ? (at - view.startAt) * 1000 : seat.mineBank + (at - seat.minedAt) * 1000;
  return Math.max(0, Math.min(view.mineWindow * 1000, bank));
}

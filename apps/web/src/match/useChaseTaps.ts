import { useEffect, useRef } from "react";
import { mineBankAt, type MatchView, type SeatView } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";

// The player's taps on the intruders in their mine, by intruder. The
// arena shows each tap at once; the taps go to the server together, a few
// times a second. Until a read of the match shows them, the arena takes them
// off the intruders' health and off the taps in hand.

/** Taps on one intruder that the last read of the match does not show yet. */
export interface ChaseTaps {
  /** Tapped, not sent yet. */
  unsent: number;
  /** Sent since the read that showed `base` health, not all counted in a read yet. */
  sent: number;
  base: number;
  /** When the first of the taps sent left, in local milliseconds. */
  since: number;
}

/** The taps on each intruder of the player's mine, by `chaseKey`. */
export type Chases = Map<string, ChaseTaps>;

/** One intruder's key among the chases: its attack, and its place in the attack. */
export const chaseKey = (attack: number, intruder: number) => `${attack}/${intruder}`;

const keyParts = (key: string) => key.split("/").map(Number) as [number, number];

/** The taps on intruders go to the server together, this often, in milliseconds. */
const sendEvery = 300;
/** The server takes 16 moves a request: one per intruder. */
const intrudersPerMove = 16;
/** Once the taps sent are this old, the read is right even if it shows fewer: the server did not count the rest (no taps left). */
const trustReadAfter = 3_000;

/** An intruder's health in a read, or 0 once the read no longer has its attack. */
const healthIn = (view: MatchView, attack: number, intruder: number) =>
  view.intrusions?.find((intrusion) => intrusion.id === attack)?.health[intruder] ?? 0;

/** Of the taps sent on an intruder, those the read that shows `health` counted. */
const countedOf = (chase: ChaseTaps, health: number, power: number) =>
  Math.max(0, Math.round((chase.base - health) / Math.max(1, power)));

/**
 * Forgets the taps sent on each intruder once a read shows them: the health
 * dropped by all of them, or the read is old enough to be right. A step of
 * its own, before the arena reads the chases (pendingOf, tapsInHand).
 */
export function settleChases(chases: Chases, view: MatchView, power: number, now = Date.now()): void {
  for (const [key, chase] of chases) {
    if (chase.sent === 0) continue;
    const [attack, intruder] = keyParts(key);
    const counted = countedOf(chase, healthIn(view, attack, intruder), power);
    if (counted >= chase.sent || now - chase.since > trustReadAfter) chase.sent = 0;
  }
}

/** Of the taps on an intruder whose health reads `health`, those the read does not show yet. */
export function pendingOf(chase: ChaseTaps | undefined, health: number, power: number): number {
  if (!chase) return 0;
  return chase.unsent + (chase.sent > 0 ? chase.sent - countedOf(chase, health, power) : 0);
}

/** Taps the player has in hand at t: a second of the mining bank holds the view's taps a second; chases not read yet are spent. */
export function tapsInHand(view: MatchView, me: SeatView, t: number, chases: Chases): number {
  let spent = 0;
  for (const chase of chases.values()) spent += chase.unsent + chase.sent;
  return (mineBankAt(view, me, t) / 1000) * view.maxClicksPerSecond - spent;
}

/**
 * The taps not sent yet, as the hits of one chase move, at most one move's
 * worth: they count as sent from now on, against the health `view` shows.
 */
export function takeUnsent(
  chases: Chases,
  view: MatchView,
  now = Date.now(),
): Array<{ attack: number; intruder: number; hits: number }> {
  const hits: Array<{ attack: number; intruder: number; hits: number }> = [];
  for (const [key, chase] of chases) {
    if (chase.unsent === 0) continue;
    const [attack, intruder] = keyParts(key);
    if (chase.sent === 0) {
      chase.base = healthIn(view, attack, intruder);
      chase.since = now;
    }
    hits.push({ attack, intruder, hits: chase.unsent });
    chase.sent += chase.unsent;
    chase.unsent = 0;
    if (hits.length === intrudersPerMove) break;
  }
  return hits;
}

/** Sends the taps on intruders a few times a second, and returns them by intruder: the arena adds a tap with each touch. */
export function useChaseTaps(session: Session, view: MatchView): Chases {
  // The timer reads these at each tick, so that a new read of the match does not restart it.
  const latest = useRef({ session, view });
  latest.current = { session, view };
  const chases = useRef<Chases>(new Map());
  useEffect(() => {
    const timer = setInterval(() => {
      const hits = takeUnsent(chases.current, latest.current.view);
      if (hits.length === 0) return;
      latest.current.session.client.chase(latest.current.view.id, hits).catch(() => {
        // A refused move counted nothing: its taps are forgotten, not shown.
        for (const hit of hits) chases.current.delete(chaseKey(hit.attack, hit.intruder));
      });
    }, sendEvery);
    return () => clearInterval(timer);
  }, []);
  return chases.current;
}

// A seat brought up to a time: what it produced since its last update, and
// the bank of taps it filled meanwhile. Nothing is
// written between two moves or reads; this integrates the gap.

import { Boost } from "@kingofthemine/core";
import * as R from "../rules.ts";
import { addToTally, Stat } from "./log.ts";
import { baseRateOf, boostUntil, clickGain, isRatsGain } from "./seat.ts";
import type { MatchState, SeatState } from "./state.ts";
import { end, start } from "./time.ts";

/** What seat s produces from its last update to t (cut at the end of the match), and over which seconds. */
export function producedBy(m: MatchState, s: SeatState, t: number): { amount: number; from: number; until: number } {
  const startAt = start(m);
  if (startAt === 0) return { amount: 0, from: s.lastUpdate, until: s.lastUpdate };
  const endAt = end(m);
  if (t > endAt) t = endAt;
  const last = Math.max(s.lastUpdate, startAt);
  if (t <= last) return { amount: 0, from: last, until: last };
  return { amount: R.produced(baseRateOf(s), s.effects, last, t), from: last, until: t };
}

/**
 * Fills seat s's bank of taps up to t: it holds MineWindow seconds of
 * clicking at most, and keeps what they are worth, each second at what a tap
 * was worth then. Taps kept for later are not paid at a better price: a
 * Pickaxe bought, a path taken or the Final Rush counts only for the taps
 * that come after it.
 */
export function accrue(m: MatchState, s: SeatState, t: number) {
  const startAt = start(m);
  if (startAt === 0 || t <= startAt) return;
  const endAt = end(m);
  if (t > endAt) t = endAt;
  if (s.minedAt < startAt) {
    s.mineBank = 0;
    s.mineValue = 0;
    s.minedAt = startAt;
  }
  // A stored seat without mineValue: its bank at what a tap is worth now.
  s.mineValue ??= R.tapsWorth(s.mineBank, clickGain(m, s, s.minedAt));
  if (t <= s.minedAt) return;
  // Each second at what a tap was worth then: cut where that changes (the Final Rush, Gem Fever).
  const fever = boostUntil(s, Boost.GemFever);
  const cuts = [endAt - R.FinalRushSeconds, fever - R.boostLasts(Boost.GemFever), fever].filter(
    (cut) => s.minedAt < cut && cut < t,
  );
  cuts.sort((a, b) => a - b);
  let from = s.minedAt;
  for (const to of [...cuts, t]) {
    const ms = Math.min((to - from) * 1000, R.MineWindow * 1000 - s.mineBank);
    if (ms > 0) {
      s.mineValue += R.tapsWorth(ms, clickGain(m, s, from));
      s.mineBank += ms;
    }
    from = to;
  }
  s.minedAt = t;
}

/** Brings seat s up to t: its bank of taps, its production, and the effects over by then. */
export function catchUpSeat(m: MatchState, s: SeatState, t: number) {
  accrue(m, s, t);
  const { amount, from, until } = producedBy(m, s, t);
  s.stock += amount;
  s.produced += amount;
  s.lastUpdate = until;
  // What this seat's Rats diverted over the same time, for the challenges:
  // counted as it flows, so a Hunt or a surrender that cuts them short counts.
  const rats = s.effects.filter(isRatsGain);
  if (rats.length > 0) addToTally(s, Stat.Stolen, R.produced(0, rats, from, until));
  s.effects = s.effects.filter((effect) => effect.end > until);
}

// A seat brought up to a time: what it produced since its last update, and
// the bank of taps it filled meanwhile. Nothing is
// written between two moves or reads; this integrates the gap.

import { Boost } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { addToTally, Stat } from "./log.ts";
import { baseRateOf, boostUntil, tapGain, isRatsGain } from "./seat.ts";
import type { MatchState, SeatState } from "./state.ts";
import { endOf, startOf } from "./time.ts";

/** What the seat produces from its last update to `at` (cut at the end of the match), and over which seconds. */
export function producedBy(
  match: MatchState,
  seat: SeatState,
  at: number,
): { amount: number; from: number; until: number } {
  const startAt = startOf(match);
  if (startAt === 0) return { amount: 0, from: seat.lastUpdate, until: seat.lastUpdate };
  const endAt = endOf(match);
  if (at > endAt) at = endAt;
  const last = Math.max(seat.lastUpdate, startAt);
  if (at <= last) return { amount: 0, from: last, until: last };
  return { amount: Rules.produced(baseRateOf(match, seat), seat.effects, last, at), from: last, until: at };
}

/**
 * Fills the seat's bank of taps up to `at`: it holds MineWindow seconds of
 * tapping at most, and keeps what they are worth, each second at what a tap
 * was worth then. Taps kept for later are not paid at a better price: a
 * Pickaxe bought, a path taken or the Final Rush counts only for the taps
 * that come after it.
 */
export function accrue(match: MatchState, seat: SeatState, at: number) {
  const startAt = startOf(match);
  if (startAt === 0 || at <= startAt) return;
  const endAt = endOf(match);
  if (at > endAt) at = endAt;
  if (seat.minedAt < startAt) {
    seat.mineBank = 0;
    seat.mineValue = 0;
    seat.minedAt = startAt;
  }
  if (at <= seat.minedAt) return;
  // Each second at what a tap was worth then: cut where that changes (the Final Rush, Gem Fever).
  const fever = boostUntil(seat, Boost.GemFever);
  const cuts = [endAt - Rules.FinalRushSeconds, fever - Rules.boostLasts(Boost.GemFever), fever].filter(
    (cut) => seat.minedAt < cut && cut < at,
  );
  cuts.sort((left, right) => left - right);
  let from = seat.minedAt;
  for (const to of [...cuts, at]) {
    const ms = Math.min((to - from) * 1000, Rules.MineWindow * 1000 - seat.mineBank);
    if (ms > 0) {
      seat.mineValue += Rules.tapsWorth(ms, tapGain(match, seat, from));
      seat.mineBank += ms;
    }
    from = to;
  }
  seat.minedAt = at;
}

/** Brings the seat up to `at`: its bank of taps, its production, and the effects over by then. */
export function catchUpSeat(match: MatchState, seat: SeatState, at: number) {
  accrue(match, seat, at);
  const { amount, from, until } = producedBy(match, seat, at);
  seat.stock += amount;
  seat.produced += amount;
  seat.lastUpdate = until;
  // What this seat's Rats diverted over the same time, for the challenges:
  // counted as it flows, so a Hunt or a surrender that cuts them short counts.
  const rats = seat.effects.filter(isRatsGain);
  if (rats.length > 0) addToTally(seat, Stat.Stolen, Rules.produced(0, rats, from, until));
  seat.effects = seat.effects.filter((effect) => effect.end > until);
}

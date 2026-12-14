// Resolution: brings a match up to a time, applying
// in time order everything that happened since its last move: intruders
// leaving, Guard posts tapping, trolls coming out or leaving, and attacks
// and convoys arriving. Every move and every read starts here.

import { AttackKind } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { resolveArrival } from "./arrival.ts";
import { guardPostsTap, intrudersLeave, nextGuardTick, nextLeave, sacksLeft } from "./intrusions.ts";
import { logEvent } from "./log.ts";
import { catchUpSeat } from "./production.ts";
import { protectionOf, rateOf } from "./seat.ts";
import type { MatchState, TrollState } from "./state.ts";
import { endOf, startOf } from "./time.ts";

/** How many intrusions over a match keeps, the latest ones. */
const keepIntrusions = 30;

/**
 * Brings the match up to `at`: every attack that arrived, every troll that
 * came or went, and every intrusion whose intruders left by `at`, in time
 * order, then every seat up to `at`. At the end, the thieves still in a mine
 * drop their sacks: the loot reaches the bridge before the end, or never.
 */
export function resolveUntil(match: MatchState, at: number) {
  const endAt = endOf(match);
  if (endAt !== 0 && at > endAt) at = endAt;
  for (;;) {
    const arrive = match.events[0]?.arrive ?? Infinity;
    const troll = nextTroll(match);
    const leaving = nextLeave(match);
    const guardAt = nextGuardTick(match);
    const first = Math.min(arrive, troll.at, leaving?.until ?? Infinity, guardAt);
    if (first > at) break;
    // At the same second: intruders leave, then Guard posts tap, then a troll moves, then attacks land.
    if (leaving && leaving.until === first) {
      intrudersLeave(match, leaving);
      continue;
    }
    if (guardAt === first) {
      guardPostsTap(match, first);
      continue;
    }
    if (troll.at <= arrive) {
      trollTurn(match, troll.troll!, troll.at);
      continue;
    }
    const event = match.events.shift()!;
    catchUpSeat(match, match.seats[event.from]!, event.arrive);
    catchUpSeat(match, match.seats[event.to]!, event.arrive);
    resolveArrival(match, event);
  }
  for (const seat of match.seats) catchUpSeat(match, seat, at);
  if (endAt !== 0 && at >= endAt) {
    for (const intrusion of match.intrusions) {
      if (intrusion.overAt !== 0) continue;
      if (intrusion.kind === AttackKind.Raid) match.seats[intrusion.to]!.stock += sacksLeft(intrusion);
      intrusion.overAt = endAt;
    }
  }
  // The last intrusions over stay: the app shows what each did, and a bot judges how well its target chases.
  const over = match.intrusions.filter((intrusion) => intrusion.overAt !== 0);
  if (over.length > keepIntrusions) {
    const drop = new Set(over.slice(0, over.length - keepIntrusions));
    match.intrusions = match.intrusions.filter((intrusion) => !drop.has(intrusion));
  }
}

/** How many trolls seat `seat` helped knock out: the ones that fell after a hit of theirs. */
export function trollsKnockedOut(match: MatchState, seatIndex: number): number {
  return match.trolls.filter((troll) => troll.over && troll.hp <= 0 && (troll.damage[seatIndex] ?? 0) > 0).length;
}

/** The next time a troll comes out or leaves. */
function nextTroll(match: MatchState): { at: number; troll: TrollState | null } {
  const startAt = startOf(match);
  let best: { at: number; troll: TrollState | null } = { at: Infinity, troll: null };
  if (startAt === 0) return best;
  for (const troll of match.trolls) {
    if (troll.over) continue;
    const at = startAt + troll.offset + (troll.hp < 0 ? 0 : troll.duration);
    if (at < best.at) best = { at, troll };
  }
  return best;
}

/** A troll comes out, or it leaves still standing. */
function trollTurn(match: MatchState, troll: TrollState, at: number) {
  for (const seat of match.seats) catchUpSeat(match, seat, at);
  if (troll.hp < 0) trollComesOut(match, troll, at);
  else trollLeaves(match, troll, at);
}

/** A troll comes out: its health and its chest are set by the players of the match then. */
function trollComesOut(match: MatchState, troll: TrollState, at: number) {
  const total = match.seats.reduce((sum, seat) => sum + rateOf(match, seat, at), 0);
  troll.hp = Rules.trollHp(match.seats.length);
  troll.maxHp = troll.hp;
  troll.chest = Rules.trollChest(total);
  troll.damage = match.seats.map(() => 0);
  logEvent(match, at, "troll_up", -1, -1, troll.chest);
}

/** A troll leaves, still standing: it takes its share from the players still in the match who hit it least. */
function trollLeaves(match: MatchState, troll: TrollState, at: number) {
  troll.over = true;
  const standing = match.seats.map((seat, seatIndex) => ({ seat, seatIndex })).filter(({ seat }) => !seat.surrendered);
  const least = Math.min(...standing.map(({ seatIndex }) => troll.damage[seatIndex] ?? 0));
  for (const { seat, seatIndex } of standing) {
    if ((troll.damage[seatIndex] ?? 0) !== least) continue;
    const loot = Rules.trollLoot(seat.stock, protectionOf(seat));
    seat.stock -= loot;
    logEvent(match, at, "troll_pillage", -1, seatIndex, loot);
  }
}

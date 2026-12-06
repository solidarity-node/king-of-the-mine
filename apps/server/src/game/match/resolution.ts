// Resolution: brings a match up to a time, applying
// in time order everything that happened since its last move: intruders
// leaving, Guard posts tapping, trolls coming out or leaving, and attacks
// and convoys arriving. Every move and every read starts here.

import { AttackKind } from "@kingofthemine/core";
import * as R from "../rules.ts";
import { resolveArrival } from "./arrival.ts";
import { guardPostsTap, intrudersLeave, nextGuardTick, nextLeave, sacksLeft } from "./intrusions.ts";
import { record } from "./log.ts";
import { catchUpSeat } from "./production.ts";
import { protectionOf, rateOf } from "./seat.ts";
import type { MatchState, TrollState } from "./state.ts";
import { end, start } from "./time.ts";

/** How many intrusions over a match keeps, the latest ones. */
const keepIntrusions = 30;

/**
 * Brings the match up to t: every attack that arrived, every troll that
 * came or went, and every intrusion whose intruders left by t, in time
 * order, then every seat up to t. At the end, the thieves still in a mine
 * drop their sacks: the loot reaches the bridge before the end, or never.
 */
export function resolveUntil(m: MatchState, t: number) {
  const endAt = end(m);
  if (endAt !== 0 && t > endAt) t = endAt;
  for (;;) {
    const arrive = m.events[0]?.arrive ?? Infinity;
    const troll = nextTroll(m);
    const leaving = nextLeave(m);
    const guardAt = nextGuardTick(m);
    const first = Math.min(arrive, troll.at, leaving?.until ?? Infinity, guardAt);
    if (first > t) break;
    // At the same second: intruders leave, then Guard posts tap, then a troll moves, then attacks land.
    if (leaving && leaving.until === first) {
      intrudersLeave(m, leaving);
      continue;
    }
    if (guardAt === first) {
      guardPostsTap(m, first);
      continue;
    }
    if (troll.at <= arrive) {
      trollTurn(m, troll.troll!, troll.at);
      continue;
    }
    const event = m.events.shift()!;
    catchUpSeat(m, m.seats[event.from]!, event.arrive);
    catchUpSeat(m, m.seats[event.to]!, event.arrive);
    resolveArrival(m, event);
  }
  for (const s of m.seats) catchUpSeat(m, s, t);
  if (endAt !== 0 && t >= endAt) {
    for (const intrusion of m.intrusions ?? []) {
      if (intrusion.overAt !== 0) continue;
      if (intrusion.kind === AttackKind.Raid) m.seats[intrusion.to]!.stock += sacksLeft(intrusion);
      intrusion.overAt = endAt;
    }
  }
  // The last intrusions over stay: the app shows what each did, and a bot judges how well its target chases.
  const over = (m.intrusions ?? []).filter((intrusion) => intrusion.overAt !== 0);
  if (over.length > keepIntrusions) {
    const drop = new Set(over.slice(0, over.length - keepIntrusions));
    m.intrusions = m.intrusions!.filter((intrusion) => !drop.has(intrusion));
  }
}

/** How many trolls seat `seat` helped knock out: the ones that fell after a hit of theirs. */
export function trollsKnockedOut(m: MatchState, seat: number): number {
  return (m.trolls ?? []).filter((troll) => troll.over && troll.hp <= 0 && (troll.damage[seat] ?? 0) > 0).length;
}

/** The next time a troll comes out or leaves. */
function nextTroll(m: MatchState): { at: number; troll: TrollState | null } {
  const startAt = start(m);
  let best: { at: number; troll: TrollState | null } = { at: Infinity, troll: null };
  if (startAt === 0) return best;
  for (const troll of m.trolls ?? []) {
    if (troll.over) continue;
    const at = startAt + troll.offset + (troll.hp < 0 ? 0 : troll.duration);
    if (at < best.at) best = { at, troll };
  }
  return best;
}

/** A troll comes out, or it leaves still standing. */
function trollTurn(m: MatchState, troll: TrollState, t: number) {
  for (const s of m.seats) catchUpSeat(m, s, t);
  if (troll.hp < 0) trollComesOut(m, troll, t);
  else trollLeaves(m, troll, t);
}

/** A troll comes out: its health and its chest are set by the players of the match then. */
function trollComesOut(m: MatchState, troll: TrollState, t: number) {
  const total = m.seats.reduce((sum, s) => sum + rateOf(s, t), 0);
  troll.hp = R.trollHp(m.seats.length);
  troll.maxHp = troll.hp;
  troll.chest = R.trollChest(total);
  troll.damage = m.seats.map(() => 0);
  record(m, t, "troll_up", -1, -1, troll.chest);
}

/** A troll leaves, still standing: it takes its share from the players still in the match who hit it least. */
function trollLeaves(m: MatchState, troll: TrollState, t: number) {
  troll.over = true;
  const standing = m.seats.map((s, seat) => ({ s, seat })).filter(({ s }) => !s.surrendered);
  const least = Math.min(...standing.map(({ seat }) => troll.damage[seat] ?? 0));
  for (const { s, seat } of standing) {
    if ((troll.damage[seat] ?? 0) !== least) continue;
    const loot = R.trollLoot(s.stock, protectionOf(s));
    s.stock -= loot;
    record(m, t, "troll_pillage", -1, seat, loot);
  }
}

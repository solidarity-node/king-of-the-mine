// The intruders of the attacks that landed:
// how they come into a mine, the order they are chased in, the Guard posts
// that tap them, and how they leave, chased or on their own.

import { AttackKind, Building } from "@kingofthemine/core";
import * as R from "../rules.ts";
import { addToTally, record, Stat } from "./log.ts";
import { catchUpSeat } from "./production.ts";
import { clickGain } from "./seat.ts";
import type { EventState, IntrusionState, MatchState, SeatState } from "./state.ts";
import { seatIndex } from "./time.ts";

/** One intruder: its intrusion, and its number in it. */
export interface Intruder {
  intrusion: IntrusionState;
  intruder: number;
}

/**
 * Puts the intruders of attack `event` in seat `victimSeat`'s mine, working
 * for seat `winnerSeat`, until `until`: one per share. Their health follows
 * the attack's cost and the victim's tap; a trap's setting scales it
 * (`tapsBP`). A cave-in's rocks keep the building they stop (`cave`).
 */
export function intrude(
  m: MatchState,
  event: EventState,
  victimSeat: number,
  winnerSeat: number,
  until: number,
  share: number[],
  { cave, tapsBP }: { cave?: { building: number; loss: number }; tapsBP?: number } = {},
) {
  const victimTap = clickGain(m, m.seats[victimSeat]!, event.arrive, { rush: false, onCrystal: false });
  const health = R.intruderTaps(event.kind, event.cost, victimTap, tapsBP) * R.BP;
  m.intrusions ??= [];
  m.intrusions.push({
    id: event.id,
    kind: event.kind,
    from: winnerSeat,
    to: victimSeat,
    landed: event.arrive,
    until,
    health: share.map(() => health),
    maxHealth: health,
    chasedAt: share.map(() => 0),
    share,
    ...(cave ?? {}),
    ...(event.kind === AttackKind.Trap ? { setting: event.setting ?? 0 } : {}),
    overAt: 0,
  });
}

/**
 * Intruder `intruder` of `intrusion` leaves at t, chased: a rat stops eating,
 * a trap or a tremor stops cutting, a thief drops its sack in the mine, and
 * the last rock frees the building.
 */
export function chaseOut(m: MatchState, intrusion: IntrusionState, intruder: number, t: number) {
  const victim = m.seats[intrusion.to]!;
  intrusion.health[intruder] = 0;
  intrusion.chasedAt[intruder] = t;
  addToTally(victim, Stat.Chased, 1);
  const last = intrusion.health.every((health) => health === 0);
  switch (intrusion.kind) {
    case AttackKind.Rats:
    case AttackKind.Trap:
    case AttackKind.Quake:
      for (const s of m.seats)
        for (const effect of s.effects)
          if (effect.source === intrusion.id && effect.intruder === intruder && effect.end > t) effect.end = t;
      break;
    case AttackKind.Raid:
      victim.stock += intrusion.share[intruder]!;
      break;
    default:
      if (last)
        for (const effect of victim.effects)
          if (effect.source === intrusion.id && effect.building !== undefined && effect.end > t) effect.end = t;
  }
  if (last) intrusion.overAt = t;
}

/** What the thieves of a raid still in the mine carry: their sacks. */
export function sacksLeft(intrusion: IntrusionState): number {
  let sacks = 0;
  for (const [intruder, health] of intrusion.health.entries()) if (health > 0) sacks += intrusion.share[intruder]!;
  return sacks;
}

/** The rats, thieves, traps and tremors in seat s's mine at t (not the rocks): what a Hunt would chase. */
export function huntable(m: MatchState, s: SeatState, t: number): Intruder[] {
  const seat = seatIndex(m, s);
  const out: Intruder[] = [];
  for (const intrusion of m.intrusions ?? []) {
    if (intrusion.to !== seat || intrusion.overAt !== 0 || intrusion.kind === AttackKind.CaveIn || t >= intrusion.until)
      continue;
    for (const [intruder, health] of intrusion.health.entries()) if (health > 0) out.push({ intrusion, intruder });
  }
  return out;
}

/** Thieves first, then traps and tremors (the Quake's), rats, and rocks last. */
function chasePriority(kind: AttackKind): number {
  switch (kind) {
    case AttackKind.Raid:
      return 0;
    case AttackKind.Trap:
    case AttackKind.Quake:
      return 1;
    case AttackKind.Rats:
      return 2;
    default:
      return 3;
  }
}

/**
 * The order the intrusions of a mine are chased in, by the Guard posts
 * and the app's Chase button: by chasePriority, then the strongest trap, or
 * the intruders that leave first. It reads only what never changes once an
 * intrusion lands, so the app can keep the order the view gives (urgency).
 */
export function chaseOrder(a: IntrusionState, b: IntrusionState): number {
  const byPriority = chasePriority(a.kind) - chasePriority(b.kind);
  if (byPriority !== 0) return byPriority;
  return a.kind === AttackKind.Trap ? b.share[0]! - a.share[0]! : a.until - b.until;
}

/** The intruder to chase first in seat `seat`'s mine: the thief nearest the bridge, the strongest trap, a rat, then a rock. */
function mostUrgent(m: MatchState, seat: number, t: number): Intruder | null {
  const list = (m.intrusions ?? [])
    .filter((intrusion) => intrusion.to === seat && intrusion.overAt === 0 && t < intrusion.until)
    .sort(chaseOrder);
  for (const intrusion of list) {
    const intruder = intrusion.health.findIndex((health) => health > 0);
    if (intruder >= 0) return { intrusion, intruder };
  }
  return null;
}

/** The intrusion whose intruders leave first, if any is still on. */
export function nextLeave(m: MatchState): IntrusionState | null {
  let best: IntrusionState | null = null;
  for (const intrusion of m.intrusions ?? [])
    if (intrusion.overAt === 0 && (!best || intrusion.until < best.until)) best = intrusion;
  return best;
}

/** The intruders still in a mine leave on their own: the thieves' sacks go over the bridge to the attacker. */
export function intrudersLeave(m: MatchState, intrusion: IntrusionState) {
  const t = intrusion.until;
  for (const s of m.seats) catchUpSeat(m, s, t);
  intrusion.overAt = t;
  if (intrusion.kind !== AttackKind.Raid) return;
  const away = sacksLeft(intrusion);
  intrusion.escaped = away;
  if (away === 0) return;
  addToTally(m.seats[intrusion.to], Stat.RaidLost, away);
  m.seats[intrusion.from]!.stock += away;
  record(m, t, "raid_escaped", intrusion.from, intrusion.to, away);
}

/** The next second Guard posts tap: one after their last tap, or after an intrusion lands in a guarded mine. */
export function nextGuardTick(m: MatchState): number {
  let best = Infinity;
  for (const intrusion of m.intrusions ?? []) {
    const guarded = (m.seats[intrusion.to]!.buildings[Building.GuardPost] ?? 0) !== 0;
    if (intrusion.overAt !== 0 || !guarded || !intrusion.health.some((health) => health > 0)) continue;
    const at = Math.max(m.guardTick ?? 0, intrusion.landed) + 1;
    if (at < intrusion.until && at < best) best = at;
  }
  return best;
}

/** Each Guard post taps the most urgent intruder in its mine once. */
export function guardPostsTap(m: MatchState, t: number) {
  for (const s of m.seats) catchUpSeat(m, s, t);
  m.guardTick = t;
  for (const [seat, s] of m.seats.entries()) {
    for (let posts = s.buildings[Building.GuardPost] ?? 0; posts > 0; posts--) {
      const prey = mostUrgent(m, seat, t);
      if (!prey) break;
      const { intrusion, intruder } = prey;
      intrusion.health[intruder] = Math.max(0, intrusion.health[intruder]! - R.GuardTapBP);
      if (intrusion.health[intruder] === 0) chaseOut(m, intrusion, intruder, t);
    }
  }
}

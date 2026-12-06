// The reads of a match: the view the app and the
// bots read, computed on a resolved copy so that a read never changes the
// stored match, and the line of an open lobby.

import {
  AttackKind,
  type IncomingAttack,
  type IntrusionView,
  type MatchView,
  type OpenMatch,
} from "@kingofthemine/core";
import * as R from "../rules.ts";
import { chaseOrder } from "./intrusions.ts";
import { invitesPending } from "./lobby.ts";
import { resolveUntil } from "./resolution.ts";
import { seatView } from "./seatView.ts";
import type { IntrusionState, MatchState } from "./state.ts";
import { levelView } from "./story.ts";
import { end, pace, start, status, teamSize, timings } from "./time.ts";

/** The attack kinds, AttackKind.Rats to AttackKind.Quake. */
const numAttackKinds = AttackKind.Quake + 1;

/** The match as it stands at t, every arrived attack applied, without changing the stored state. */
export function view(stored: MatchState, t: number): MatchView {
  const m: MatchState = structuredClone(stored);
  if (!m.settled && start(m) !== 0) resolveUntil(m, t);
  const matchStatus = status(m, t);
  const timing = timings(m);
  const out: MatchView = {
    id: m.id,
    format: m.format,
    length: m.length,
    status: matchStatus,
    now: t,
    createdAt: m.createdAt,
    lobbyDeadline: m.lobbyDeadline,
    startAt: start(m),
    endAt: end(m),
    ranked: m.ranked,
    ...(m.onChain ? { onChain: true, leaveWait: R.RankedLeaveWait } : {}),
    surrenderTeam: m.surrenderTeam,
    ratsDuration: timing.ratsDuration,
    finalRushSeconds: R.FinalRushSeconds,
    ...(m.level ? { campaign: levelView(m) } : {}),
    ...(m.invite ? { invite: { ...structuredClone(m.invite), pending: invitesPending(m) } } : {}),
    chaseShareBP: R.ChaseShareBP,
    trapSettings: Array.from({ length: R.NumTrapSettings }, (_, setting) => R.trapSetting(setting, pace(m))),
    raidShieldDuration: timing.raidShield,
    caveInDuration: timing.caveInDuration,
    sendFeeBP: R.SendFeeBP,
    minSend: R.MinSend,
    interceptShareBP: R.InterceptShareBP,
    trollLootBP: R.TrollLootBP,
    craftMineBP: R.CraftMineBP,
    caveInRefundBP: R.CaveInRefundBP,
    maxInFlight: R.MaxInFlight,
    intruders: Array.from({ length: numAttackKinds }, (_, kind) => intruderCount(kind)),
    trolls: (m.trolls ?? []).map((troll) => ({
      at: start(m) + troll.offset,
      until: start(m) + troll.offset + troll.duration,
      hp: troll.hp,
      maxHp: troll.maxHp,
      chest: troll.chest,
      damage: [...troll.damage],
      over: troll.over,
    })),
    convoyFeeBP: R.ConvoyFeeBP,
    convoyTravel: timing.travelConvoy,
    maxClicksPerSecond: R.MaxClicksPerSecond,
    mineWindow: R.MineWindow,
    mineGrace: R.MineGrace,
    maxHeroes: R.MaxHeroes,
    maxGuardPosts: R.MaxGuardPosts,
    maxHeroLevel: R.MaxHeroLevel,
  };
  out.emotes = (m.emotes ?? []).filter((said) => t - said.at < 15).map((said) => ({ ...said }));
  if (m.settled) {
    out.winner = m.winner;
    out.summary = m.summary ?? [];
    out.proof = m.proof;
    return out;
  }
  const running = matchStatus === "running";
  out.players = m.seats.map((s, seat) => seatView(m, seat, s, t, running));
  out.incoming = m.events.map(
    (event): IncomingAttack => ({
      id: event.id,
      kind: event.kind,
      ...(event.setting !== undefined ? { setting: event.setting } : {}),
      ...(event.kind === AttackKind.Convoy
        ? { gems: event.cost, interceptGems: R.applyBP(event.cost, R.InterceptShareBP) }
        : {}),
      ...(event.convoy !== undefined ? { convoy: event.convoy } : {}),
      from: event.from,
      to: event.to,
      launchedAt: event.launched,
      arriveAt: event.arrive,
    }),
  );
  out.intrusions = (m.intrusions ?? []).map((intrusion) => intrusionView(m, intrusion, t, urgencyOf(m, intrusion)));
  out.log = m.log.map((entry) => ({ ...entry }));
  return out;
}

/** How many intruders an attack of this kind brings into a mine; 0 for the kinds that bring none. */
function intruderCount(kind: number): number {
  return kind === AttackKind.Convoy || kind === AttackKind.Intercept ? 0 : R.intruderSpec(kind).count;
}

/** An intrusion's place in the order its mine's intrusions are chased in (chaseOrder), 0 first. */
function urgencyOf(m: MatchState, intrusion: IntrusionState): number {
  return (m.intrusions ?? []).filter((other) => other.to === intrusion.to && chaseOrder(other, intrusion) < 0).length;
}

/** An intrusion as the app shows it: its intruders, and what it took from the mine so far against what it would take left alone. */
function intrusionView(m: MatchState, intrusion: IntrusionState, t: number, urgency: number): IntrusionView {
  const { taken, potential } = takenSoFar(m, intrusion, t);
  return {
    id: intrusion.id,
    kind: intrusion.kind,
    from: intrusion.from,
    to: intrusion.to,
    landedAt: intrusion.landed,
    until: intrusion.until,
    health: [...intrusion.health],
    maxHealth: intrusion.maxHealth,
    chasedAt: [...intrusion.chasedAt],
    share: [...intrusion.share],
    ...(intrusion.building !== undefined ? { building: intrusion.building, loss: intrusion.loss ?? 0 } : {}),
    ...(intrusion.setting !== undefined ? { setting: intrusion.setting } : {}),
    overAt: intrusion.overAt,
    taken,
    potential,
    urgency,
  };
}

/**
 * What an intrusion took from its mine up to t, and what it would take left
 * alone: rats and a trap their share per second until chased; thieves what
 * reached the bridge, against all their sacks; rocks the building's
 * production until the last is chased.
 */
function takenSoFar(m: MatchState, intrusion: IntrusionState, t: number): { taken: number; potential: number } {
  const stop = Math.min(end(m) || Infinity, intrusion.until);
  const now = Math.min(t, stop);
  const since = (until: number) => Math.max(0, until - intrusion.landed);
  if (intrusion.kind === AttackKind.Rats || intrusion.kind === AttackKind.Trap) {
    let taken = 0;
    let potential = 0;
    for (const [intruder, share] of intrusion.share.entries()) {
      taken += share * since(Math.min(now, intrusion.chasedAt[intruder] || Infinity));
      potential += share * since(stop);
    }
    return { taken, potential };
  }
  if (intrusion.kind === AttackKind.Raid) {
    return { taken: intrusion.escaped ?? 0, potential: intrusion.share.reduce((a, b) => a + b, 0) };
  }
  const cleared = intrusion.health.every((health) => health === 0) ? Math.max(...intrusion.chasedAt) : Infinity;
  const loss = intrusion.loss ?? 0;
  return { taken: loss * since(Math.min(now, cleared)), potential: loss * since(stop) };
}

export function openMatchView(m: MatchState): OpenMatch {
  const perTeam = R.seatsOf(m.format) / 2;
  return {
    id: m.id,
    format: m.format,
    length: m.length,
    taken: m.seats.length,
    seats: R.seatsOf(m.format),
    free: [perTeam - teamSize(m, 0), perTeam - teamSize(m, 1)],
    lobbyDeadline: m.lobbyDeadline,
  };
}

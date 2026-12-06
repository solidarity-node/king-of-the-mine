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
import * as Rules from "../rules.ts";
import { chaseOrder } from "./intrusions.ts";
import { invitesPending } from "./lobby.ts";
import { resolveUntil } from "./resolution.ts";
import { seatView } from "./seatView.ts";
import type { IntrusionState, MatchState } from "./state.ts";
import { levelView } from "./story.ts";
import { endOf, pace, startOf, status, teamSize, timings } from "./time.ts";

/** The attack kinds, AttackKind.Rats to AttackKind.Quake. */
const numAttackKinds = AttackKind.Quake + 1;

/** The match as it stands at `now`, every arrived attack applied, without changing the stored state. */
export function view(stored: MatchState, now: number): MatchView {
  const match: MatchState = structuredClone(stored);
  if (!match.settled && startOf(match) !== 0) resolveUntil(match, now);
  const matchStatus = status(match, now);
  const timing = timings(match);
  const out: MatchView = {
    id: match.id,
    format: match.format,
    length: match.length,
    status: matchStatus,
    now,
    createdAt: match.createdAt,
    lobbyDeadline: match.lobbyDeadline,
    startAt: startOf(match),
    endAt: endOf(match),
    ranked: match.ranked,
    ...(match.onChain ? { onChain: true, leaveWait: Rules.RankedLeaveWait } : {}),
    surrenderTeam: match.surrenderTeam,
    ratsDuration: timing.ratsDuration,
    finalRushSeconds: Rules.FinalRushSeconds,
    ...(match.level ? { campaign: levelView(match) } : {}),
    ...(match.invite ? { invite: { ...structuredClone(match.invite), pending: invitesPending(match) } } : {}),
    chaseShareBP: Rules.ChaseShareBP,
    trapSettings: Array.from({ length: Rules.NumTrapSettings }, (_, setting) =>
      Rules.trapSetting(setting, pace(match)),
    ),
    raidShieldDuration: timing.raidShield,
    caveInDuration: timing.caveInDuration,
    sendFeeBP: Rules.SendFeeBP,
    minSend: Rules.MinSend,
    interceptShareBP: Rules.InterceptShareBP,
    trollLootBP: Rules.TrollLootBP,
    craftMineBP: Rules.CraftMineBP,
    workshopLengths: Rules.AllLengths.filter(Rules.workshopOpen),
    milestoneBP: Rules.MilestoneBP,
    overtimeBP: Rules.OvertimeBP,
    gemFeverBP: Rules.GemFeverBP,
    overdriveBP: Rules.OverdriveBP,
    caveInRefundBP: Rules.CaveInRefundBP,
    maxInFlight: Rules.MaxInFlight,
    intruders: Array.from({ length: numAttackKinds }, (_, kind) => intruderCount(kind)),
    trolls: match.trolls.map((troll) => ({
      at: startOf(match) + troll.offset,
      until: startOf(match) + troll.offset + troll.duration,
      hp: troll.hp,
      maxHp: troll.maxHp,
      chest: troll.chest,
      damage: [...troll.damage],
      over: troll.over,
    })),
    convoyFeeBP: Rules.ConvoyFeeBP,
    convoyTravel: timing.travelConvoy,
    maxClicksPerSecond: Rules.MaxClicksPerSecond,
    mineWindow: Rules.MineWindow,
    mineGrace: Rules.MineGrace,
    maxHeroes: Rules.MaxHeroes,
    maxGuardPosts: Rules.MaxGuardPosts,
    guardTapEvery: Rules.GuardTapEvery,
    guardTapBP: Rules.GuardTapBP,
    maxMoves: Rules.MaxMoves,
    maxHeroLevel: Rules.MaxHeroLevel,
  };
  out.emotes = match.emotes.filter((said) => now - said.at < Rules.EmoteShownFor).map((said) => ({ ...said }));
  if (match.settled) {
    out.winner = match.winner;
    out.summary = match.summary ?? [];
    out.proof = match.proof;
    return out;
  }
  const running = matchStatus === "running";
  out.players = match.seats.map((seat, seatIndex) => seatView(match, seatIndex, seat, now, running));
  out.incoming = match.events.map(
    (event): IncomingAttack => ({
      id: event.id,
      kind: event.kind,
      ...(event.setting !== undefined ? { setting: event.setting } : {}),
      ...(event.kind === AttackKind.Convoy
        ? { gems: event.cost, interceptGems: Rules.applyBP(event.cost, Rules.InterceptShareBP) }
        : {}),
      ...(event.convoy !== undefined ? { convoy: event.convoy } : {}),
      from: event.from,
      to: event.to,
      launchedAt: event.launched,
      arriveAt: event.arrive,
    }),
  );
  out.intrusions = match.intrusions.map((intrusion) =>
    intrusionView(match, intrusion, now, urgencyOf(match, intrusion)),
  );
  out.log = match.log.map((entry) => ({ ...entry }));
  return out;
}

/** How many intruders an attack of this kind brings into a mine; 0 for the kinds that bring none. */
function intruderCount(kind: number): number {
  return kind === AttackKind.Convoy || kind === AttackKind.Intercept ? 0 : Rules.intruderSpec(kind).count;
}

/** An intrusion's place in the order its mine's intrusions are chased in (chaseOrder), 0 first. */
function urgencyOf(match: MatchState, intrusion: IntrusionState): number {
  return match.intrusions.filter((other) => other.to === intrusion.to && chaseOrder(other, intrusion) < 0).length;
}

/** An intrusion as the app shows it: its intruders, and what it took from the mine so far against what it would take left alone. */
function intrusionView(match: MatchState, intrusion: IntrusionState, now: number, urgency: number): IntrusionView {
  const { taken, potential } = takenSoFar(match, intrusion, now);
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
 * What an intrusion took from its mine up to `now`, and what it would take left
 * alone: rats, a trap and a Quake's tremors their share per second until
 * chased; thieves what reached the bridge, against all their sacks; rocks
 * the building's production until the last is chased.
 */
function takenSoFar(match: MatchState, intrusion: IntrusionState, now: number): { taken: number; potential: number } {
  const stop = Math.min(endOf(match) || Infinity, intrusion.until);
  const upTo = Math.min(now, stop);
  const since = (until: number) => Math.max(0, until - intrusion.landed);
  if (intrusion.kind === AttackKind.Rats || intrusion.kind === AttackKind.Trap || intrusion.kind === AttackKind.Quake) {
    let taken = 0;
    let potential = 0;
    for (const [intruder, share] of intrusion.share.entries()) {
      taken += share * since(Math.min(upTo, intrusion.chasedAt[intruder] || Infinity));
      potential += share * since(stop);
    }
    return { taken, potential };
  }
  if (intrusion.kind === AttackKind.Raid) {
    return { taken: intrusion.escaped ?? 0, potential: intrusion.share.reduce((sum, share) => sum + share, 0) };
  }
  const cleared = intrusion.health.every((health) => health === 0) ? Math.max(...intrusion.chasedAt) : Infinity;
  const loss = intrusion.loss ?? 0;
  return { taken: loss * since(Math.min(upTo, cleared)), potential: loss * since(stop) };
}

export function openMatchView(match: MatchState): OpenMatch {
  const perTeam = Rules.seatsOf(match.format) / 2;
  return {
    id: match.id,
    format: match.format,
    length: match.length,
    taken: match.seats.length,
    seats: Rules.seatsOf(match.format),
    free: [perTeam - teamSize(match, 0), perTeam - teamSize(match, 1)],
    lobbyDeadline: match.lobbyDeadline,
  };
}

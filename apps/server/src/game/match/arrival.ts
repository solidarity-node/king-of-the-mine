// What happens when something on its way arrives:
// a convoy or a fake one reaches a teammate, an interception catches a
// convoy, and an attack lands in a mine as intruders, unless the Sentinel
// sends it back or the Crystal Shield bounces it off.

import { AttackKind, Boost, Hero } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { intrude } from "./intrusions.ts";
import { logEvent } from "./log.ts";
import { boostOn, buildingsRateOf, craftsOf, disabled, modsOf, pathsOf, protectionOf, rateOf } from "./seat.ts";
import type { EventState, MatchState } from "./state.ts";
import { pace, timings } from "./time.ts";

/** Resolves what arrives with `event`, at its arrival. A target whose Return to Sender is open sends an attack back, once. */
export function resolveArrival(match: MatchState, event: EventState) {
  if (event.kind === AttackKind.Convoy) {
    convoyArrives(match, event);
    return;
  }
  const sender = match.seats[event.from]!;
  const target = match.seats[event.to]!;
  const at = event.arrive;
  sender.inFlight--;
  if (event.kind === AttackKind.Intercept) {
    interceptArrives(match, event);
    return;
  }
  if (at < target.heroUntil[Hero.Sentinel]!) {
    target.heroUntil[Hero.Sentinel] = 0;
    logEvent(match, at, "returned", event.from, event.to, 0);
    landAttack(match, event, event.from, event.to);
    return;
  }
  // The Crystal Shield: what lands while it works bounces off, and its sender's gems are lost.
  if (boostOn(target, Boost.CrystalShield, at)) {
    logEvent(match, at, "shielded", event.from, event.to, 0);
    return;
  }
  landAttack(match, event, event.to, event.from);
}

/** A convoy reaches the teammate with what it carries; a fake one shows what it was at the end of its way: nothing. */
function convoyArrives(match: MatchState, convoy: EventState) {
  const at = convoy.arrive;
  if (convoy.decoy) {
    logEvent(match, at, "decoy", convoy.from, convoy.to, convoy.cost);
    return;
  }
  match.seats[convoy.to]!.stock += convoy.cost;
  logEvent(match, at, "convoy", convoy.from, convoy.to, convoy.cost);
}

/** An interception reaches its convoy, if it is still on its way, and steals part of it; a fake one holds nothing. */
function interceptArrives(match: MatchState, intercept: EventState) {
  const at = intercept.arrive;
  const convoy = match.events.find((event) => event.id === intercept.convoy && event.kind === AttackKind.Convoy);
  if (!convoy) {
    logEvent(match, at, "intercept_missed", intercept.from, intercept.to, 0);
    return;
  }
  if (convoy.decoy) {
    logEvent(match, at, "intercept_decoy", intercept.from, intercept.to, 0);
    return;
  }
  const stolen = Rules.applyBP(convoy.cost, Rules.InterceptShareBP);
  convoy.cost -= stolen;
  match.seats[intercept.from]!.stock += stolen;
  logEvent(match, at, "intercept", intercept.from, intercept.to, stolen);
}

/**
 * Lands attack `event` in seat `victimSeat`'s mine, for the benefit of seat
 * `winnerSeat`: the sender, or the Sentinel who sent it back. It lands as
 * intruders: a trap and tremors that cut the mining, rats that each
 * eat a share of the production, rocks that stop a building until the last
 * one is chased, thieves who each carry a share of the loot to the bridge.
 */
function landAttack(match: MatchState, event: EventState, victimSeat: number, winnerSeat: number) {
  switch (event.kind) {
    case AttackKind.Trap:
      landTrap(match, event, victimSeat, winnerSeat);
      break;
    case AttackKind.Quake:
      landQuake(match, event, victimSeat, winnerSeat);
      break;
    case AttackKind.Rats:
      landRats(match, event, victimSeat, winnerSeat);
      break;
    case AttackKind.CaveIn:
      landCaveIn(match, event, victimSeat, winnerSeat);
      break;
    case AttackKind.Raid:
      landRaid(match, event, victimSeat, winnerSeat);
      break;
  }
}

/** A trap cuts the victim's mining while it stays, by its setting; it brings its sender nothing. */
function landTrap(match: MatchState, event: EventState, victimSeat: number, winnerSeat: number) {
  const victim = match.seats[victimSeat]!;
  const at = event.arrive;
  const trap = Rules.trapSetting(event.setting ?? 0, pace(match));
  const cut = Rules.applyBP(rateOf(match, victim, at), trap.cutBP);
  logEvent(match, at, "trap", winnerSeat, victimSeat, cut);
  if (cut <= 0) return;
  const until = at + trap.lasts;
  victim.effects.push({ start: at, end: until, delta: -cut, source: event.id, intruder: 0 });
  intrude(match, event, victimSeat, winnerSeat, until, [cut], { tapsBP: trap.tapsBP });
}

/** Tremors cut half of what the victim's buildings mine, frozen as they land; they bring their sender nothing. */
function landQuake(match: MatchState, event: EventState, victimSeat: number, winnerSeat: number) {
  const victim = match.seats[victimSeat]!;
  const at = event.arrive;
  const cut = Rules.applyBP(buildingsRateOf(match, victim), Rules.QuakeCutBP);
  logEvent(match, at, "quake", winnerSeat, victimSeat, cut);
  if (cut <= 0) return;
  const until = at + Rules.quakeLasts(pace(match));
  const shares = Rules.split(cut, Rules.intruderSpec(event.kind).count);
  for (const [intruder, share] of shares.entries()) {
    if (share > 0) victim.effects.push({ start: at, end: until, delta: -share, source: event.id, intruder });
  }
  intrude(match, event, victimSeat, winnerSeat, until, shares);
}

/** Rats divert part of the victim's production to the winner while they stay, each rat its share. */
function landRats(match: MatchState, event: EventState, victimSeat: number, winnerSeat: number) {
  const victim = match.seats[victimSeat]!;
  const winner = match.seats[winnerSeat]!;
  const sender = match.seats[event.from]!;
  const at = event.arrive;
  const diverted = Rules.ratsDiversion(rateOf(match, victim, at), sender.heroes);
  logEvent(match, at, "rats", winnerSeat, victimSeat, diverted);
  if (diverted <= 0) return;
  const until = at + timings(match).ratsDuration;
  const shares = Rules.split(diverted, Rules.intruderSpec(event.kind).count);
  for (const [intruder, share] of shares.entries()) {
    if (share === 0) continue;
    victim.effects.push({ start: at, end: until, delta: -share, source: event.id, intruder });
    winner.effects.push({ start: at, end: until, delta: share, source: event.id, intruder });
  }
  intrude(match, event, victimSeat, winnerSeat, until, shares);
}

/** A cave-in stops the victim's building worth the most until its rocks are chased; on a mine without one, half its cost comes back. */
function landCaveIn(match: MatchState, event: EventState, victimSeat: number, winnerSeat: number) {
  const victim = match.seats[victimSeat]!;
  const winner = match.seats[winnerSeat]!;
  const at = event.arrive;
  const { building, loss } = Rules.caveIn(
    victim.race,
    victim.buildings,
    disabled(victim, at),
    victim.heroes,
    pathsOf(victim),
    craftsOf(victim),
    modsOf(victim).prodBP,
    pace(match),
  );
  if (building < 0) {
    const refund = Rules.caveInRefund(event.cost);
    winner.stock += refund;
    logEvent(match, at, "cave_in_empty", winnerSeat, victimSeat, refund);
    return;
  }
  const until = at + timings(match).caveInDuration;
  victim.effects.push({ start: at, end: until, delta: -loss, source: event.id, building });
  logEvent(match, at, "cave_in", winnerSeat, victimSeat, loss);
  const rocks = new Array<number>(Rules.intruderSpec(event.kind).count).fill(0);
  intrude(match, event, victimSeat, winnerSeat, until, rocks, { cave: { building, loss } });
}

/** Thieves take part of the victim's unprotected hoard at once; it reaches the winner only over the bridge. */
function landRaid(match: MatchState, event: EventState, victimSeat: number, winnerSeat: number) {
  const victim = match.seats[victimSeat]!;
  const sender = match.seats[event.from]!;
  const at = event.arrive;
  if (at < victim.raidShieldUntil) {
    logEvent(match, at, "raid_blocked", winnerSeat, victimSeat, 0);
    return;
  }
  const protection = event.wallwalk ? 0 : protectionOf(victim);
  const loot = Rules.raidLoot(victim.stock, protection, sender.race, sender.heroes, event.cost);
  logEvent(match, at, "raid", winnerSeat, victimSeat, loot);
  if (loot <= 0) return;
  victim.stock -= loot;
  victim.raidShieldUntil = at + timings(match).raidShield;
  const until = at + Rules.thievesRun(pace(match), victim.heroes, sender.race);
  intrude(match, event, victimSeat, winnerSeat, until, Rules.split(loot, Rules.intruderSpec(event.kind).count));
}

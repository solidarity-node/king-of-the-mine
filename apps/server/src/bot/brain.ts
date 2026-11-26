// The bot's decisions: one action per turn, from the match as the realm
// computed it. The realm stays the only judge of the rules; the estimates
// below (loot, diverted production) are rough heuristics to pick a move,
// not a copy of the rules.

import { AttackKind, Building, Race, type MatchView, type SeatView } from "@clickerwars/core";

export type BotAction =
  | { kind: "reveal" }
  | { kind: "settle" }
  | { kind: "rush" }
  | { kind: "build"; building: Building }
  | { kind: "attack"; target: number; attack: AttackKind }
  | { kind: "ferret" }
  | { kind: "hide" }
  | { kind: "wait" };

// Heuristic shares, close to the rules: enough to rank moves.
const raidShare = 0.25;
const ratsShare = 0.2;
const goblinLootBonus = 1.5;
/** An attack is worth it when its expected gain beats its cost by this factor. */
const attackMargin = 1.4;
/** A building is worth it when it pays back well before the end. */
const paybackMargin = 1.3;

export function decide(view: MatchView, me: SeatView): BotAction {
  const t = view.now;
  switch (view.status) {
    case "reveal":
      return me.revealed ? { kind: "wait" } : { kind: "reveal" };
    case "ended":
      return { kind: "settle" };
    case "running":
      break;
    default:
      return { kind: "wait" };
  }

  const defense = defend(view, me, t);
  if (defense) return defense;
  if (me.rushReadyAt <= t) return { kind: "rush" };

  const hidden = t < me.hideUntil; // a hidden player cannot spend
  if (hidden) return { kind: "wait" };

  const attack = bestAttack(view, me, t);
  if (attack) return attack;
  const build = bestBuilding(view, me, t);
  if (build) return build;
  return { kind: "wait" };
}

/** Answers the first attack coming at the bot, if answering is worth it. */
function defend(view: MatchView, me: SeatView, t: number): BotAction | null {
  for (const a of view.incoming ?? []) {
    if (a.to !== me.seat || a.arriveAt <= t) continue;
    if (a.kind === AttackKind.Rats) {
      const loss = me.rate * ratsShare * view.ratsDuration;
      if (me.ferrets === 0 && me.ferretCost <= me.stock && me.ferretCost < loss && t >= me.hideUntil) {
        return { kind: "ferret" };
      }
      continue;
    }
    // A raid: hide if the hiding place covers its arrival and it would hurt.
    const covered = a.arriveAt < t + view.hideDuration;
    const alreadySafe = a.arriveAt < me.hideUntil || a.arriveAt < me.raidShieldUntil;
    const stockThen = me.stock + me.rate * (a.arriveAt - t);
    const loss = stockThen * (1 - me.protection / 10_000) * raidShare;
    if (covered && !alreadySafe && me.hideReadyAt <= t && loss >= 10_000) return { kind: "hide" };
  }
  return null;
}

function bestAttack(view: MatchView, me: SeatView, t: number): BotAction | null {
  if (me.inFlight >= 2) return null;
  let best: { value: number; action: BotAction } | null = null;
  for (const enemy of view.players ?? []) {
    if (enemy.team === me.team || enemy.surrendered) continue;

    // Raid: steal part of the enemy's unprotected stock.
    const raidCost = me.attackCost[AttackKind.Raid];
    const raidArrive = t + me.attackTravel[AttackKind.Raid];
    if (me.attackReadyAt[AttackKind.Raid] <= t && me.stock >= raidCost && raidArrive < view.endAt) {
      const blocked = raidArrive < enemy.hideUntil || raidArrive < enemy.raidShieldUntil;
      const stockThen = enemy.stock + enemy.rate * (raidArrive - t);
      let loot = stockThen * (1 - enemy.protection / 10_000) * raidShare;
      if (me.race === Race.Goblin) loot *= goblinLootBonus;
      loot = Math.min(loot, 3 * raidCost);
      if (!blocked && loot >= attackMargin * raidCost) {
        const value = loot - raidCost;
        if (!best || value > best.value) best = { value, action: { kind: "attack", target: enemy.seat, attack: AttackKind.Raid } };
      }
    }

    // Rats: divert part of the enemy's production for a while.
    const ratsCost = me.attackCost[AttackKind.Rats];
    const ratsArrive = t + me.attackTravel[AttackKind.Rats];
    if (me.attackReadyAt[AttackKind.Rats] <= t && me.stock >= ratsCost && ratsArrive < view.endAt && enemy.ferrets === 0) {
      const lasts = Math.min(view.ratsDuration, view.endAt - ratsArrive);
      const gain = enemy.rate * ratsShare * lasts;
      if (gain >= attackMargin * ratsCost) {
        const value = gain - ratsCost;
        if (!best || value > best.value) best = { value, action: { kind: "attack", target: enemy.seat, attack: AttackKind.Rats } };
      }
    }
  }
  return best?.action ?? null;
}

function bestBuilding(view: MatchView, me: SeatView, t: number): BotAction | null {
  const remaining = view.endAt - t;
  let best: { score: number; building: Building } | null = null;
  for (const b of [Building.Prospector, Building.MineShaft, Building.CrystalForge]) {
    const cost = me.nextCost[b] ?? 0;
    const gain = me.buildingGain[b] ?? 0;
    if (cost <= 0 || gain <= 0 || me.stock < cost) continue;
    const payback = cost / gain; // seconds
    if (payback * paybackMargin >= remaining) continue;
    const score = gain / cost;
    if (!best || score > best.score) best = { score, building: b };
  }
  if (best) return { kind: "build", building: best.building };

  // A strongbox once the hoard is worth protecting and nothing better is left.
  const boxCost = me.nextCost[Building.Strongbox] ?? 0;
  const enemiesCanRaid = (view.players ?? []).some((p) => p.team !== me.team);
  if (enemiesCanRaid && boxCost > 0 && me.stock >= 4 * boxCost && me.protection < 4_500 && remaining > 60) {
    return { kind: "build", building: Building.Strongbox };
  }
  return null;
}

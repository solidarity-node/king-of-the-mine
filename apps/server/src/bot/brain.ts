// The bot's decisions: one action per turn, from the match as the realm
// computed it. The realm stays the only judge of the rules: the bot reads
// its estimates (raid loot, production rats would divert, what a hero's
// active would give) and only weighs them against costs.

import { AttackKind, Building, Hero, Race, Upgrade, type MatchView, type SeatView } from "@clickerwars/core";

export type BotAction =
  | { kind: "reveal" }
  | { kind: "settle" }
  | { kind: "mine"; gems: number }
  | { kind: "build"; building: Building }
  | { kind: "upgrade"; upgrade: Upgrade }
  | { kind: "attack"; target: number; attack: AttackKind }
  | { kind: "ferret" }
  | { kind: "hide" }
  | { kind: "hire"; hero: Hero }
  | { kind: "levelUp"; hero: Hero }
  | { kind: "useHero"; hero: Hero; target: number }
  | { kind: "wait" };

/** An attack is worth it when its expected gain beats its cost by this factor. */
const attackMargin = 1.4;
/** A building is worth it when it pays back well before the end. */
const paybackMargin = 1.3;

/** The three heroes the bot hires for each race, in order: its style. */
export const heroPlan: Record<Race, [Hero, Hero, Hero]> = {
  [Race.Gnome]: [Hero.Foreman, Hero.Engineer, Hero.Sentinel],
  [Race.Goblin]: [Hero.Pilferer, Hero.RatTamer, Hero.Foreman],
  [Race.Dwarf]: [Hero.Sentinel, Hero.Foreman, Hero.FerretBreeder],
  [Race.Sprite]: [Hero.Engineer, Hero.Foreman, Hero.RatTamer],
};

export function decide(view: MatchView, me: SeatView): BotAction {
  const t = view.now;
  switch (view.status) {
    case "reveal":
      return me.revealed ? { kind: "wait" } : { kind: "reveal" };
    case "ended":
      // The last mined gems can still be saved for a few seconds; then settle.
      if (t < view.endAt + view.mineGrace) return mineNow(view, me, t, true) ?? { kind: "wait" };
      return { kind: "settle" };
    case "running":
      break;
    default:
      return { kind: "wait" };
  }

  const defense = defend(view, me, t);
  if (defense) return defense;
  const mine = mineNow(view, me, t);
  if (mine) return mine;
  // Actives are free: a hidden bot can use them too.
  const active = heroActive(view, me, t);
  if (active) return active;

  const hidden = t < me.hideUntil; // a hidden player cannot spend
  if (hidden) return { kind: "wait" };

  const attack = bestAttack(view, me, t);
  if (attack) return attack;
  const hire = nextHire(view, me, t);
  if (hire) return hire;
  const build = bestBuilding(view, me, t);
  if (build) return build;
  const level = nextLevel(view, me, t);
  if (level) return level;
  return { kind: "wait" };
}

/** The bot mines by hand at the maximum rate, and saves the gems when the
 * minute its bank of clicking time holds is nearly full, and a last time
 * once time is up. */
function mineNow(view: MatchView, me: SeatView, t: number, last = false): BotAction | null {
  const until = Math.min(t, view.endAt);
  const since = Math.max(me.minedAt, view.startAt);
  const bank = me.minedAt < view.startAt ? 0 : me.mineBank / 1000;
  const seconds = Math.floor(Math.min(view.mineWindow, bank + until - since));
  if (seconds <= 0 || (!last && seconds < 45)) return null;
  return { kind: "mine", gems: seconds * view.maxClicksPerSecond * me.clickGain };
}

function ready(me: SeatView, hero: Hero, t: number): boolean {
  const h = me.heroes[hero];
  return !!h && h.level > 0 && h.readyAt <= t;
}

/** Answers the first attack coming at the bot, if answering is worth it. */
function defend(view: MatchView, me: SeatView, t: number): BotAction | null {
  for (const a of view.incoming ?? []) {
    if (a.to !== me.seat || a.arriveAt <= t) continue;
    // The Sentinel sends back any attack that lands while the window is open.
    const sentinel = me.heroes[Hero.Sentinel];
    if (sentinel && ready(me, Hero.Sentinel, t) && sentinel.until <= t && a.arriveAt < t + sentinel.duration) {
      return { kind: "useHero", hero: Hero.Sentinel, target: -1 };
    }
    if (a.kind === AttackKind.Rats) {
      const loss = (view.players?.[a.from]?.ratsLoss[me.seat] ?? 0) * view.ratsDuration;
      if (me.ferrets === 0 && me.ferretCost <= me.stock && me.ferretCost < loss && t >= me.hideUntil) {
        return { kind: "ferret" };
      }
      continue;
    }
    // A raid: hide if the hiding place covers its arrival and it would hurt.
    const covered = a.arriveAt < t + view.hideDuration;
    const alreadySafe = a.arriveAt < me.hideUntil || a.arriveAt < me.raidShieldUntil;
    const loss = view.players?.[a.from]?.raidLoot[me.seat] ?? 0;
    if (covered && !alreadySafe && me.hideReadyAt <= t && loss >= 10_000) return { kind: "hide" };
  }
  // Rats already in the mine: the Ferret Breeder drives them out.
  if (ready(me, Hero.FerretBreeder, t) && (me.heroes[Hero.FerretBreeder]?.value ?? 0) > 0) {
    return { kind: "useHero", hero: Hero.FerretBreeder, target: -1 };
  }
  return null;
}

/** Fires a hero's active as soon as it gives something. */
function heroActive(view: MatchView, me: SeatView, t: number): BotAction | null {
  for (const hero of [Hero.Foreman, Hero.Engineer] as const) {
    if (ready(me, hero, t) && (me.heroes[hero]?.value ?? 0) > 0) return { kind: "useHero", hero, target: -1 };
  }
  const enemies = (view.players ?? []).filter((p) => p.team !== me.team && !p.surrendered);
  if (ready(me, Hero.RatTamer, t) && me.inFlight < 2 && t + me.attackTravel[AttackKind.Rats] < view.endAt) {
    const target = enemies
      .filter((e) => e.ferrets === 0)
      .sort((a, b) => (me.ratsLoss[b.seat] ?? 0) - (me.ratsLoss[a.seat] ?? 0))[0];
    if (target && (me.ratsLoss[target.seat] ?? 0) > 0) return { kind: "useHero", hero: Hero.RatTamer, target: target.seat };
  }
  // Wallwalk is worth arming against Strongboxes, just before the next raid.
  if (ready(me, Hero.Pilferer, t) && !me.wallwalk && me.attackReadyAt[AttackKind.Raid] <= t + 5 && enemies.some((e) => e.protection > 0)) {
    return { kind: "useHero", hero: Hero.Pilferer, target: -1 };
  }
  return null;
}

/** Hires the next hero of the race's plan, once the bot can afford it comfortably. */
function nextHire(view: MatchView, me: SeatView, t: number): BotAction | null {
  if (me.hireCost <= 0 || me.stock < 1.2 * me.hireCost || view.endAt - t < 75) return null;
  const plan = heroPlan[(me.race in heroPlan ? me.race : Race.Gnome) as Race];
  const hero = plan.find((h) => (me.heroes[h]?.level ?? 0) === 0);
  return hero === undefined ? null : { kind: "hire", hero };
}

/** Levels up a hired hero once the bot is rich and the match long enough. */
function nextLevel(view: MatchView, me: SeatView, t: number): BotAction | null {
  if (view.endAt - t < 90) return null;
  const plan = heroPlan[(me.race in heroPlan ? me.race : Race.Gnome) as Race];
  for (const hero of plan) {
    const h = me.heroes[hero];
    if (h && h.level > 0 && h.levelCost > 0 && me.stock >= 3 * h.levelCost) return { kind: "levelUp", hero };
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
      const loot = me.raidLoot[enemy.seat] ?? 0;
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
      const gain = (me.ratsLoss[enemy.seat] ?? 0) * lasts;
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
  let best: { score: number; action: BotAction } | null = null;
  const consider = (cost: number, gain: number, action: BotAction) => {
    if (cost <= 0 || gain <= 0 || me.stock < cost) return;
    const payback = cost / gain; // seconds
    if (payback * paybackMargin >= remaining) return;
    const score = gain / cost;
    if (!best || score > best.score) best = { score, action };
  };
  for (const b of [Building.Prospector, Building.MineShaft, Building.CrystalForge]) {
    consider(me.nextCost[b] ?? 0, me.buildingGain[b] ?? 0, { kind: "build", building: b });
  }
  // A click upgrade is worth its extra gems per click at the bot's clicking rate.
  for (const u of [Upgrade.Pickaxe, Upgrade.Instinct]) {
    const extra = ((me.clickGainAfter[u] ?? 0) - me.clickGain) * view.maxClicksPerSecond;
    consider(me.upgradeCost[u] ?? 0, extra, { kind: "upgrade", upgrade: u });
  }
  if (best) return (best as { action: BotAction }).action;

  // A strongbox once the hoard is worth protecting and nothing better is left.
  const boxCost = me.nextCost[Building.Strongbox] ?? 0;
  const enemiesCanRaid = (view.players ?? []).some((p) => p.team !== me.team);
  if (enemiesCanRaid && boxCost > 0 && me.stock >= 4 * boxCost && me.protection < 4_500 && remaining > 60) {
    return { kind: "build", building: Building.Strongbox };
  }
  return null;
}

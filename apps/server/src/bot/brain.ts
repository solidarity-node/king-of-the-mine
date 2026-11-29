// The bot's decisions: one action per turn, from the match as the referee
// (game/match.ts) computed it. The referee stays the only judge of the
// rules: the bot reads its estimates (raid loot, production rats would
// divert or a cave-in disable, what a hero's active would give) and only
// weighs them against costs, as a player reading the screen would.

import { AttackKind, BotLevel, Building, Hero, Race, Upgrade, type MatchView, type SeatView } from "@clickerwars/core";

export type BotAction =
  | { kind: "mine"; gems: number }
  | { kind: "build"; building: Building }
  | { kind: "upgrade"; upgrade: Upgrade }
  | { kind: "attack"; target: number; attack: AttackKind; masked?: boolean }
  | { kind: "ferret" }
  | { kind: "traps" }
  | { kind: "send"; to: number; gems: number }
  | { kind: "intercept"; convoy: number }
  | { kind: "troll"; hits: number }
  | { kind: "emote"; emote: number }
  | { kind: "hide" }
  | { kind: "hire"; hero: Hero }
  | { kind: "levelUp"; hero: Hero }
  | { kind: "useHero"; hero: Hero; target: number }
  | { kind: "wait" };

/**
 * An attack is worth it when what it swings beats its cost by this factor.
 * The biggest hoard wins, so what the opponent loses counts as much as what
 * the bot gains: rats and raids swing twice what they bring.
 */
const attackMargin = 1.4;
/** A building is worth it when it pays back well before the end. */
const paybackMargin = 1.3;
/** Seconds of clicking the bot gathers before it saves them. */
const saveEvery = 5;

/**
 * How each level plays: how fast it taps the
 * crystal (a share of the limit), how much an attack must swing to be worth
 * it, how often it answers an attack, when it starts attacking, and how
 * many heroes it hires and levels up.
 */
const styles: Record<BotLevel, { tapping: number; margin: number; answers: number; calmFor: number; heroes: number; levels: boolean; troll: number }> = {
  [BotLevel.Easy]: { tapping: 0.45, margin: 3, answers: 0.4, calmFor: 60, heroes: 1, levels: false, troll: 0.35 },
  [BotLevel.Normal]: { tapping: 0.75, margin: 2, answers: 0.75, calmFor: 20, heroes: 2, levels: true, troll: 0.6 },
  [BotLevel.Hard]: { tapping: 1, margin: attackMargin, answers: 1, calmFor: 0, heroes: 3, levels: true, troll: 0.7 },
};

/** A number in [0, 1) that changes every second and from seat to seat: the bot's mood. */
const mood = (t: number, seat: number) => ((Math.sin(t * 12.9898 + seat * 78.233) * 43758.5453) % 1 + 1) % 1;

/** The three heroes the bot hires for each race, in order: its style. */
export const heroPlan: Record<Race, [Hero, Hero, Hero]> = {
  [Race.Gnome]: [Hero.Foreman, Hero.Engineer, Hero.Sentinel],
  [Race.Goblin]: [Hero.Foreman, Hero.Engineer, Hero.Pilferer],
  [Race.Dwarf]: [Hero.Foreman, Hero.Engineer, Hero.Sentinel],
  [Race.Sprite]: [Hero.Foreman, Hero.Engineer, Hero.RatTamer],
};

export function decide(view: MatchView, me: SeatView, level: BotLevel = BotLevel.Hard): BotAction {
  const t = view.now;
  const style = styles[level] ?? styles[BotLevel.Hard];
  const paced = (a: BotAction | null): BotAction | null =>
    a?.kind === "mine" ? { kind: "mine", gems: Math.max(1000, Math.floor((a.gems * style.tapping) / 1000) * 1000) } : a;
  switch (view.status) {
    case "ended":
      // The last mined gems can still be saved for a few seconds; then the server settles.
      if (t < view.endAt + view.mineGrace) {
        const save = paced(mineNow(view, me, t, true));
        if (save) return save;
      }
      // A good sport: "Good game!" once the time is up.
      if (!view.emotes?.some((e) => e.seat === me.seat)) return { kind: "emote", emote: 0 };
      return { kind: "wait" };
    case "running":
      break;
    default:
      return { kind: "wait" };
  }

  if (mood(t, me.seat) < style.answers) {
    const defense = defend(view, me, t);
    if (defense) return defense;
  }
  // A troll in the tunnel: part of the taps go to it, so as not to be the one it robs.
  const troll = view.trolls?.find((x) => !x.over && x.hp > 0 && x.at <= t && t < x.until);
  if (troll && mood(t + 0.5, me.seat) < style.troll) {
    const taps = mineNow(view, me, t);
    if (taps?.kind === "mine") {
      const hits = Math.min(troll.hp, Math.floor((taps.gems / me.clickGain) * style.tapping));
      if (hits > 0) return { kind: "troll", hits };
    }
  }
  const mine = paced(mineNow(view, me, t));
  if (mine) return mine;
  // Actives are free: a hidden bot can use them too.
  const active = heroActive(view, me, t);
  if (active) return active;

  const hidden = t < me.hideUntil; // a hidden player cannot spend
  if (hidden) return { kind: "wait" };

  if (t >= view.startAt + style.calmFor) {
    const attack = bestAttack(view, me, t, style.margin);
    if (attack) return attack;
  }
  const hired = me.heroes.filter((h) => h.level > 0).length;
  if (hired < style.heroes) {
    const hire = nextHire(view, me, t);
    if (hire) return hire;
  }
  const build = bestBuilding(view, me, t);
  if (build) return build;
  if (style.levels) {
    const up = nextLevel(view, me, t);
    if (up) return up;
  }
  return { kind: "wait" };
}

/** The bot mines by hand at the maximum rate, and saves the gems every few
 * seconds, as the app does, and a last time once time is up. */
function mineNow(view: MatchView, me: SeatView, t: number, last = false): BotAction | null {
  const until = Math.min(t, view.endAt);
  const since = Math.max(me.minedAt, view.startAt);
  const bank = me.minedAt < view.startAt ? 0 : me.mineBank / 1000;
  const seconds = Math.floor(Math.min(view.mineWindow, bank + until - since));
  if (seconds <= 0 || (!last && seconds < saveEvery)) return null;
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
    if (a.kind === AttackKind.CaveIn) {
      // Traps pay off when the production the cave-in would take is worth more than they cost.
      const lasts = Math.min(view.caveInDuration, view.endAt - a.arriveAt);
      const loss = (view.players?.[a.from]?.caveInLoss[me.seat] ?? 0) * lasts;
      if (me.traps === 0 && me.trapsCost <= me.stock && me.trapsCost < loss && t >= me.hideUntil) return { kind: "traps" };
      continue;
    }
    // A raid, or a masked attack (it may be a raid): hide if the hiding place covers its arrival and it would hurt.
    const covered = a.arriveAt < t + view.hideDuration;
    const alreadySafe = a.arriveAt < me.hideUntil || a.arriveAt < me.raidShieldUntil;
    const loss = view.players?.[a.from]?.raidLoot[me.seat] ?? 0;
    if (covered && !alreadySafe && me.hideReadyAt <= t && loss >= 10_000) return { kind: "hide" };
    // Otherwise, in 2v2, move part of the hoard to a teammate the raids leave alone.
    const evacuate = evacuation(view, me, t, loss);
    if (!alreadySafe && evacuate) return evacuate;
  }
  // Rats already in the mine: the Ferret Breeder drives them out.
  if (ready(me, Hero.FerretBreeder, t) && (me.heroes[Hero.FerretBreeder]?.value ?? 0) > 0) {
    return { kind: "useHero", hero: Hero.FerretBreeder, target: -1 };
  }
  return null;
}

/**
 * Sends gems to a teammate out of a raid's reach: four times what the raid
 * would steal, so that it steals about that much less, for a fee of 20 %.
 */
function evacuation(view: MatchView, me: SeatView, t: number, loot: number): BotAction | null {
  if (loot < 20_000 || me.sendReadyAt > t || t < me.hideUntil) return null;
  const raided = new Set((view.incoming ?? []).filter((a) => a.kind === AttackKind.Raid && a.arriveAt > t).map((a) => a.to));
  const mate = (view.players ?? []).find((p) => p.team === me.team && p.seat !== me.seat && !p.surrendered && !raided.has(p.seat));
  const gems = Math.floor(Math.min(me.stock - 10_000, 4 * loot) / 1000) * 1000;
  if (!mate || gems < 1000) return null;
  return { kind: "send", to: mate.seat, gems };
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

function bestAttack(view: MatchView, me: SeatView, t: number, margin = attackMargin): BotAction | null {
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
      if (!blocked && 2 * loot >= margin * raidCost) {
        const value = 2 * loot - raidCost;
        // A target that could hide from a raid it sees coming gets a masked one, when the bot is rich enough.
        const maskedArrive = t + me.attackTravel[AttackKind.CaveIn];
        const masked = enemy.hideReadyAt <= raidArrive && me.stock >= 1.5 * me.attackCost[AttackKind.CaveIn] && maskedArrive < view.endAt;
        if (!best || value > best.value) best = { value, action: { kind: "attack", target: enemy.seat, attack: AttackKind.Raid, masked } };
      }
    }

    // Cave-in: take a building out of the enemy's mine for a while; what they lose counts as much as a gain.
    const caveCost = me.attackCost[AttackKind.CaveIn];
    const caveArrive = t + me.attackTravel[AttackKind.CaveIn];
    if (me.attackReadyAt[AttackKind.CaveIn] <= t && me.stock >= caveCost && caveArrive < view.endAt && enemy.traps === 0) {
      const lasts = Math.min(view.caveInDuration, view.endAt - caveArrive);
      const denied = (me.caveInLoss[enemy.seat] ?? 0) * lasts;
      if (denied >= margin * caveCost) {
        const value = denied - caveCost;
        if (!best || value > best.value) best = { value, action: { kind: "attack", target: enemy.seat, attack: AttackKind.CaveIn } };
      }
    }

    // Rats: divert part of the enemy's production for a while.
    const ratsCost = me.attackCost[AttackKind.Rats];
    const ratsArrive = t + me.attackTravel[AttackKind.Rats];
    if (me.attackReadyAt[AttackKind.Rats] <= t && me.stock >= ratsCost && ratsArrive < view.endAt && enemy.ferrets === 0) {
      const lasts = Math.min(view.ratsDuration, view.endAt - ratsArrive);
      const gain = (me.ratsLoss[enemy.seat] ?? 0) * lasts;
      if (2 * gain >= margin * ratsCost) {
        const value = 2 * gain - ratsCost;
        if (!best || value > best.value) best = { value, action: { kind: "attack", target: enemy.seat, attack: AttackKind.Rats } };
      }
    }
  }
  // Interception: half of a convoy of the other team, if the bot can get there first.
  for (const c of view.incoming ?? []) {
    const to = view.players?.[c.to];
    if (c.kind !== AttackKind.Convoy || !to || to.team === me.team || to.traps > 0) continue;
    if (me.interceptReadyAt > t || me.stock < me.interceptCost || t + me.interceptTravel >= c.arriveAt) continue;
    const swing = 2 * Math.floor((c.gems ?? 0) / 2); // stolen from them, gained by the bot
    if (swing >= margin * me.interceptCost) {
      const value = swing - me.interceptCost;
      if (!best || value > best.value) best = { value, action: { kind: "intercept", convoy: c.id } };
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

// The bot's decisions: one action per turn, from the match as the referee
// (game/match/view.ts) computed it. The referee stays the only judge of the
// rules: the bot reads its estimates (raid loot, production rats would
// divert or a cave-in disable, what a hero's active would give) and only
// weighs them against costs, as a player reading the screen would.

import {
  AttackKind,
  Boost,
  BotLevel,
  Building,
  Craft,
  Fork,
  Goal,
  Hero,
  intrusionsIn,
  mineBankAt,
  OpenHeroes,
  OpenInstinct,
  OpenPickaxe,
  Race,
  Upgrade,
  type IncomingAttack,
  type IntrusionView,
  type MatchView,
  type Move,
  type SeatView,
} from "@kingofthemine/core";

/** The taps on one intruder: a "chase" move without its kind. */
type ChaseHit = Omit<Extract<Move, { kind: "chase" }>, "kind">;

/**
 * The bot's action for a turn: one of the moves a player sends (Move, in
 * packages/core), except that its taps on intruders come in one "chase"
 * that names each intruder (toMoves, in pool.ts, makes one move of each),
 * and "wait" does nothing. A bot never surrenders.
 */
export type BotAction =
  | Exclude<Move, { kind: "chase" } | { kind: "surrender" }>
  | { kind: "chase"; hits: ChaseHit[] }
  | { kind: "wait" };

/**
 * An attack is worth it when what it swings beats its cost by this factor.
 * The biggest hoard wins, so what the opponent loses counts as much as what
 * the bot gains: rats and raids swing twice what they bring.
 */
const attackMargin = 1.4;
/** A building is worth it when it pays back well before the end. */
const paybackMargin = 1.3;
/** Seconds of tapping the bot gathers before it saves them. */
const saveEvery = 5;

/**
 * How each level plays: how fast it taps the
 * crystal (a share of the limit), how much an attack must swing to be worth
 * it, how often it answers an attack, how many seconds it takes to notice
 * intruders and how many it taps a turn, when it starts attacking, how
 * many heroes it hires and levels up, and whether it sets traps and builds
 * Guard posts (Easy keeps to the first attacks, for new players).
 */
const styles: Record<
  BotLevel,
  {
    tapping: number;
    margin: number;
    answers: number;
    react: number;
    /** Taps on intruders a turn (about 1.5 s). */
    chase: number;
    calmFor: number;
    heroes: number;
    levels: boolean;
    troll: number;
    /** Traps and Guard posts. */
    traps: boolean;
    guards: boolean;
    /** The path to take at each fork, by Fork; 0 or absent lets the bot weigh them, -1 takes none. The simulator sets it to compare paths. */
    paths?: number[];
    /** The heroes to hire, in order, instead of the race's plan (heroPlan). The simulator sets it to compare heroes. */
    hireOrder?: Hero[];
    /** Taps every intruder, worth it or not: the story simulator's player on a level whose goal is to chase them. */
    chaseAll?: boolean;
    /** Seconds between two looks at the shop (mines, tap upgrades, heroes, Guard posts), as a player opens the sheets now and then; 0 or absent: every turn. */
    shopEvery?: number;
  }
> = {
  [BotLevel.Easy]: {
    tapping: 0.45,
    margin: 3,
    answers: 0.4,
    react: 4,
    chase: 6,
    calmFor: 60,
    heroes: 1,
    levels: false,
    troll: 0.35,
    traps: false,
    guards: false,
  },
  [BotLevel.Normal]: {
    tapping: 0.65,
    margin: 2,
    answers: 0.7,
    react: 2.5,
    chase: 10,
    calmFor: 20,
    heroes: 2,
    levels: true,
    troll: 0.6,
    traps: true,
    guards: true,
  },
  [BotLevel.Hard]: {
    tapping: 1,
    margin: attackMargin,
    answers: 1,
    react: 0.5,
    chase: 18,
    calmFor: 0,
    heroes: 3,
    levels: true,
    troll: 0.7,
    traps: true,
    guards: true,
  },
};
export type BotStyle = (typeof styles)[BotLevel];

/**
 * Outside the story, Easy and Normal play at a person's pace: Easy as
 * someone who has just found the game (1.5 taps a second, a look at the
 * shop every 12 s), Normal as a player who knows it (2.5 taps a second,
 * every 6 s). Hard keeps the limit and shops every turn. A story level
 * sets its bot's pace itself (levelStyle).
 */
export const versusPace: Record<BotLevel, Partial<BotStyle>> = {
  [BotLevel.Easy]: { tapping: 0.25, shopEvery: 12 },
  [BotLevel.Normal]: { tapping: 0.42, shopEvery: 6 },
  [BotLevel.Hard]: {},
};

/** How long a look at the shop lasts: a turn or two of the bot. */
const shopLook = 3;

/** Whether the bot looks at the shop at `now`: always without shopEvery, else for shopLook seconds every shopEvery, each seat at a moment of its own. */
function shopOpen(view: MatchView, me: SeatView, style: BotStyle): boolean {
  if (!style.shopEvery) return true;
  return (view.now - view.startAt + 1.7 * me.seat) % style.shopEvery < shopLook;
}

/** In a story level, whether this seat may send an attack, and whether something is open; anything goes elsewhere. */
const mayAttack = (me: SeatView, kind: AttackKind) => !me.allowed || (me.allowed.attacks & (1 << kind)) !== 0;
const isOpen = (me: SeatView, bit: number) => !me.allowed || (me.allowed.open & bit) !== 0;
/** Whether a story level leaves this seat the crystal and the chase by hand (NoTap, NoChase): a refused move would sink the whole batch. */
const mayTap = (me: SeatView) => me.allowed?.tap !== false;
const mayChase = (me: SeatView) => me.allowed?.chase !== false;

/**
 * In a story level about defending (chasing intruders, keeping gems from
 * raids), the bot sends what the level gives it as soon as it can pay,
 * after 15 s, so that a level about rats has rats in it. Elsewhere it plays
 * its own game: spending everything on attacks would only make it poorer.
 * In a level about hiring a hero, it hires none, so that the player's hero
 * wins it. In a level about knocking out trolls, it hits every troll at its
 * own pace: a troll takes 180 hits in 40 s, more than a person taps alone. A
 * second goal about defending or trolls counts as much as the first. In the
 * first chapters, except where the player defends or fights trolls, it taps
 * no faster than earlyStoryTapping.
 */
function levelStyle(view: MatchView, me: SeatView, base: BotStyle): Partial<BotStyle> {
  const goals = [view.campaign?.goal, view.campaign?.goal2];
  const defend = !!me.allowed?.attacks && (goals.includes(Goal.Chase) || goals.includes(Goal.RaidLoss));
  const trolls = goals.includes(Goal.Trolls);
  // Where the player defends, the bot's mining pays for what it sends: it keeps its pace; and where trolls must fall, its taps help.
  const early = defend || trolls ? undefined : storyTapping(view, me);
  const pace = early === undefined ? {} : { tapping: Math.min(base.tapping, early) };
  const heroes = view.campaign?.goal === Goal.WinWithHero ? { heroes: 0 } : {};
  const hits = trolls ? { troll: 1 } : {};
  if (!me.allowed?.attacks) return { ...pace, ...heroes, ...hits };
  return defend
    ? { margin: 0, calmFor: 15, traps: mayAttack(me, AttackKind.Trap), ...hits }
    : { ...pace, ...heroes, traps: mayAttack(me, AttackKind.Trap), ...hits };
}

/**
 * How fast the bot of a story level taps in chapters 1 to 5 (four levels
 * each), a share of the limit: the first bots are beginners too, and tap a
 * little faster each chapter, up to their level's own pace from chapter 6.
 */
export const earlyStoryTapping = [0.15, 0.15, 0.2, 0.25, 0.35];

/** The story bot's tapping in the first chapters; undefined elsewhere, and for the level's player (a story level seats its player first). */
function storyTapping(view: MatchView, me: SeatView): number | undefined {
  const n = view.campaign?.level ?? 0;
  if (n <= 0 || me.seat === 0) return undefined;
  return earlyStoryTapping[Math.floor((n - 1) / 4)];
}

/** A number in [0, 1) that changes every second and from seat to seat: the bot's mood. */
const mood = (at: number, seat: number) => (((Math.sin(at * 12.9898 + seat * 78.233) * 43758.5453) % 1) + 1) % 1;

/** The three heroes the bot hires for each race, in order: its style. */
export const heroPlan: Record<Race, [Hero, Hero, Hero]> = {
  [Race.Gnome]: [Hero.Foreman, Hero.Engineer, Hero.Sentinel],
  [Race.Goblin]: [Hero.Foreman, Hero.Engineer, Hero.Pilferer],
  [Race.Dwarf]: [Hero.Foreman, Hero.Engineer, Hero.Sentinel],
  [Race.Sprite]: [Hero.Foreman, Hero.Engineer, Hero.RatTamer],
};

/** What the caller keeps for a bot from one turn to the next: when it last gave its taps (a save, or hits on the troll). */
export interface BotMemory {
  tappedAt?: number;
}

/** Notes in `memory` what an action the game took did: a save or hits on the troll spend the taps made since the last one. */
export function remember(memory: BotMemory, action: BotAction, now: number) {
  if (action.kind === "mine" || action.kind === "troll") memory.tappedAt = now;
}

/**
 * One action for the bot in seat `me`. `tweak` changes its style: the
 * simulator gives each bot reflexes of its own. `memory` is what the caller
 * keeps for it (remember): without it, the bot counts its taps from the
 * start of the match.
 */
export function decide(
  view: MatchView,
  me: SeatView,
  level: BotLevel = BotLevel.Hard,
  tweak?: Partial<BotStyle>,
  memory: BotMemory = {},
): BotAction {
  const now = view.now;
  const base = styles[level] ?? styles[BotLevel.Hard];
  const style = { ...base, ...(view.campaign ? levelStyle(view, me, base) : versusPace[level]), ...tweak };
  switch (view.status) {
    case "ended":
      // The last mined gems can still be saved for a few seconds; then the server settles.
      if (now < view.endAt + view.mineGrace) {
        const save = mayTap(me) ? mineNow(view, me, now, style.tapping, memory, true) : null;
        if (save) return save;
      }
      // A good sport: "Good game!" once the time is up.
      if (!view.emotes?.some((said) => said.seat === me.seat)) return { kind: "emote", emote: 0 };
      return { kind: "wait" };
    case "running":
      break;
    default:
      return { kind: "wait" };
  }

  if (mood(now, me.seat) < style.answers) {
    const defense = defend(view, me, now, style);
    if (defense) return defense;
  }
  // A troll in the tunnel: part of the taps go to it, so as not to be the one it robs.
  const troll = view.trolls?.find((it) => !it.over && it.hp > 0 && it.at <= now && now < it.until);
  if (troll && mood(now + 0.5, me.seat) < style.troll) {
    const taps = mineNow(view, me, now, style.tapping, memory);
    if (taps?.kind === "mine") {
      const hits = Math.min(troll.hp, Math.floor(taps.gems / me.tapGain));
      if (hits > 0) return { kind: "troll", hits };
    }
  }
  const mine = mayTap(me) ? mineNow(view, me, now, style.tapping, memory) : null;
  if (mine) return mine;
  // A path costs nothing: take it as soon as the milestone is reached.
  const path = pickPath(view, me, now, style);
  if (path) return path;
  const active = heroActive(view, me, now);
  if (active) return active;
  const boost = boostNow(view, me, now, style.tapping);
  if (boost) return boost;
  const bait = fakeConvoy(view, me, now);
  if (bait) return bait;

  if (now >= view.startAt + style.calmFor) {
    const attack = bestAttack(view, me, now, style.margin, style.traps);
    if (attack) return attack;
  }
  if (!shopOpen(view, me, style)) return { kind: "wait" };
  if (style.guards) {
    const guard = guardPost(view, me, now);
    if (guard) return guard;
  }
  const hired = me.heroes.filter((hero) => hero.level > 0).length;
  if (hired < style.heroes) {
    const hire = nextHire(view, me, now, style.hireOrder);
    if (hire) return hire;
  }
  const build = bestBuilding(view, me, now);
  if (build) return build;
  if (style.levels) {
    const up = nextLevel(view, me, now, style.hireOrder);
    if (up) return up;
  }
  return { kind: "wait" };
}

/**
 * The path to take at the first fork reached, from what each path
 * gives now (pathGain) and the time left: Deep Veins its gain every second,
 * Cheap Picks its saving on each Prospector the bot's mining could buy;
 * Golden Pick and Sharp Instinct their gain on every tap, Steady Hand more
 * than its gain now, the more so the more time is left, as taps grow with
 * the mining; Final Rush only on the last taps.
 */
function pickPath(view: MatchView, me: SeatView, now: number, style: BotStyle): BotAction | null {
  const fork = me.forkOpen.findIndex((open) => open);
  if (fork < 0) return null;
  const forced = style.paths?.[fork];
  if (forced === -1) return null;
  if (forced === 1 || forced === 2) return { kind: "path", fork, path: forced };
  const left = Math.max(0, view.endAt - now);
  const taps = view.maxTapsPerSecond * style.tapping;
  const [one = 0, two = 0] = me.pathGain[fork] ?? [];
  let first: number, second: number;
  if (fork === Fork.Prospectors) {
    const next = me.nextCost[Building.Prospector] ?? 0;
    first = one * left;
    second = next > 0 ? (two * me.rate * left) / next : 0;
  } else if (fork === Fork.Pickaxe) {
    first = one * taps * left;
    second = (1 + left / 300) * two * taps * left;
  } else {
    first = one * taps * left;
    second = two * taps * Math.min(left, view.finalRushSeconds);
  }
  return { kind: "path", fork, path: second > first ? 2 : 1 };
}

/**
 * The bot taps the crystal at `tapping` of the limit, and saves the gems
 * every few seconds, as the app does, and a last time once time is up: the
 * taps of the seconds since it last gave them (BotMemory), which its bank
 * holds at most. A bot slower than the limit leaves time in its bank, as a
 * player who taps slowly does: saving whenever the bank holds a few seconds
 * would make it tap at the limit each time it has nothing else to do.
 */
function mineNow(
  view: MatchView,
  me: SeatView,
  now: number,
  tapping: number,
  memory: BotMemory,
  last = false,
): BotAction | null {
  const at = Math.min(now, view.endAt);
  const since = at - Math.max(memory.tappedAt ?? view.startAt, view.startAt);
  const seconds = Math.min(mineBankAt(view, me, at) / 1000, since * tapping);
  if (seconds <= 0 || (!last && (since < saveEvery || seconds < saveEvery * tapping))) return null;
  const gems = Math.floor((seconds * view.maxTapsPerSecond * me.tapGain) / 1000) * 1000;
  return gems > 0 ? { kind: "mine", gems } : null;
}

/** Whether a hero of the bot is hired and its active ready at t. */
function ready(me: SeatView, hero: Hero, now: number): boolean {
  const state = me.heroes[hero];
  return !!state && state.level > 0 && state.readyAt <= now;
}

/** Taps the bot has in hand at t: its bank of tapping time, maxTapsPerSecond taps a second of it. */
function tapsInHand(view: MatchView, me: SeatView, now: number): number {
  return Math.floor((mineBankAt(view, me, now) / 1000) * view.maxTapsPerSecond);
}

/**
 * Answers attacks: the Sentinel sends back one about to land, gems move to
 * a teammate before a big raid (2v2), the Ferret Breeder hunts a crowd, and
 * the bot taps the intruders in its mine that are worth more than the
 * mining the taps cost: the thieves first, before they reach the bridge,
 * then the rats, then rocks it can clear in time.
 */
function defend(view: MatchView, me: SeatView, now: number, style: BotStyle): BotAction | null {
  for (const incoming of view.incoming ?? []) {
    if (
      incoming.to !== me.seat ||
      incoming.arriveAt <= now ||
      incoming.kind === AttackKind.Convoy ||
      incoming.kind === AttackKind.Intercept
    ) {
      continue;
    }
    // The Sentinel sends back any attack that lands while the window is open.
    const sentinel = me.heroes[Hero.Sentinel];
    if (
      sentinel &&
      ready(me, Hero.Sentinel, now) &&
      sentinel.until <= now &&
      incoming.arriveAt < now + sentinel.duration
    ) {
      return { kind: "useHero", hero: Hero.Sentinel, target: -1 };
    }
    // The Crystal Shield: what lands while it works bounces off; worth it against a big raid or a Quake.
    const shield = me.boosts[Boost.CrystalShield];
    if (
      me.workshop &&
      shield &&
      shield.cost > 0 &&
      shield.readyAt <= now &&
      shield.until <= now &&
      me.stock >= shield.cost &&
      incoming.arriveAt < now + shield.lasts
    ) {
      if (harmOf(view, me, incoming) > 1.5 * shield.cost) return { kind: "boost", boost: Boost.CrystalShield };
    }
    // In 2v2, part of the hoard moves to a teammate the raids leave alone.
    if (incoming.kind === AttackKind.Raid && incoming.arriveAt >= me.raidShieldUntil) {
      const evacuate = evacuation(view, me, now, view.players?.[incoming.from]?.raidLoot[me.seat] ?? 0);
      if (evacuate) return evacuate;
    }
  }
  const mine = intrusionsIn(view, me.seat, now);
  if (mine.length === 0) return null;
  // The Ferret Breeder's Hunt chases every rat, thief, trap and tremor at once: worth it on a crowd.
  if (ready(me, Hero.FerretBreeder, now) && (me.heroes[Hero.FerretBreeder]?.value ?? 0) >= 3) {
    return { kind: "useHero", hero: Hero.FerretBreeder, target: -1 };
  }
  if (!mayChase(me)) return null;
  let budget = Math.min(style.chase, tapsInHand(view, me, now));
  const tapCost = me.tapGain; // what a tap would have mined
  const need = (health: number) => Math.ceil(health / Math.max(1, me.tapPower));
  const hits: ChaseHit[] = [];
  // In the order the server ranked them (urgency): thieves first, then traps and tremors, rats, rocks.
  const noticed = mine
    .filter((intrusion) => now - intrusion.landedAt >= style.react)
    .sort((left, right) => left.urgency - right.urgency);
  for (const intrusion of noticed) {
    const left = intrusion.until - now;
    if (intrusion.kind === AttackKind.CaveIn) {
      // Rocks free the building only when the last one goes: tap them all, or none.
      const all = intrusion.health.reduce((sum, health) => sum + need(health), 0);
      if (all * tapCost > (intrusion.loss ?? 0) * left) continue;
    }
    for (const [intruder, health] of intrusion.health.entries()) {
      if (health <= 0 || budget <= 0) continue;
      const needed = need(health);
      const worth = chaseWorth(intrusion, intruder, left, needed * tapCost);
      if (worth < needed * tapCost && !style.chaseAll) continue;
      const taps = Math.min(needed, budget);
      budget -= taps;
      hits.push({ attack: intrusion.id, intruder, hits: taps });
    }
  }
  return hits.length > 0 ? { kind: "chase", hits } : null;
}

/** What an attack on its way would cost the bot if it landed, for the Crystal Shield: a raid its loot, a Quake what its tremors cut; 0 for the others. */
function harmOf(view: MatchView, me: SeatView, incoming: IncomingAttack): number {
  const from = view.players?.[incoming.from];
  switch (incoming.kind) {
    case AttackKind.Raid:
      return from?.raidLoot[me.seat] ?? 0;
    case AttackKind.Quake:
      return (from?.quakeLoss[me.seat] ?? 0) * (from?.quakeLasts ?? 0);
    default:
      return 0;
  }
}

/**
 * What chasing an intruder is worth, `left` seconds before it would leave,
 * against `tapsCost`, what the taps it needs would mine: a thief its sack
 * (twice: kept, and not given), a rat twice what it eats until then, a trap
 * or a tremor what it cuts until then. Rocks were judged together, as a
 * whole cave-in (defend): just above their taps.
 */
function chaseWorth(intrusion: IntrusionView, intruder: number, left: number, tapsCost: number): number {
  switch (intrusion.kind) {
    case AttackKind.Raid:
      return 2 * intrusion.share[intruder]!;
    case AttackKind.Rats:
      return 2 * intrusion.share[intruder]! * left;
    case AttackKind.Trap:
    case AttackKind.Quake:
      return intrusion.share[intruder]! * left;
    default:
      return tapsCost + 1;
  }
}

/**
 * Sends gems to a teammate out of a raid's reach: four times what the raid
 * would steal, so that it steals about that much less, for a fee of 20 %.
 */
function evacuation(view: MatchView, me: SeatView, now: number, loot: number): BotAction | null {
  if (loot < 20_000 || me.sendReadyAt > now) return null;
  const raided = new Set(
    (view.incoming ?? [])
      .filter((attack) => attack.kind === AttackKind.Raid && attack.arriveAt > now)
      .map((attack) => attack.to),
  );
  const mate = (view.players ?? []).find(
    (player) => player.team === me.team && player.seat !== me.seat && !player.surrendered && !raided.has(player.seat),
  );
  const gems = Math.floor(Math.min(me.stock - 10_000, 4 * loot) / 1000) * 1000;
  if (!mate || gems < 1000) return null;
  return { kind: "send", to: mate.seat, gems };
}

/**
 * A fake convoy, now and then in 2v2: when an opponent could pay to
 * intercept it, the bot shows half its hoard on the way to its teammate. It
 * costs less than the interception it baits.
 */
function fakeConvoy(view: MatchView, me: SeatView, now: number): BotAction | null {
  if (me.decoyCost <= 0 || me.decoyReadyAt > now || me.stock < 3 * me.decoyCost || mood(now + 0.25, me.seat) > 0.04) {
    return null;
  }
  if (now - view.startAt < 30 || view.endAt - now < view.convoyTravel + 10) return null;
  const mate = (view.players ?? []).find(
    (player) => player.team === me.team && player.seat !== me.seat && !player.surrendered,
  );
  const baited = (view.players ?? []).some(
    (player) => player.team !== me.team && !player.surrendered && player.stock >= player.interceptCost,
  );
  const gems = Math.floor(me.stock / 2 / 1000) * 1000;
  if (!mate || !baited || gems < 1000) return null;
  return { kind: "send", to: mate.seat, gems, decoy: true };
}

/** Fires a hero's active as soon as it gives something. */
function heroActive(view: MatchView, me: SeatView, now: number): BotAction | null {
  for (const hero of [Hero.Foreman, Hero.Engineer] as const) {
    if (ready(me, hero, now) && (me.heroes[hero]?.value ?? 0) > 0) return { kind: "useHero", hero, target: -1 };
  }
  const enemies = (view.players ?? []).filter((player) => player.team !== me.team && !player.surrendered);
  if (
    ready(me, Hero.RatTamer, now) &&
    mayAttack(me, AttackKind.Rats) &&
    me.inFlight < view.maxInFlight &&
    now + me.attackTravel[AttackKind.Rats] < view.endAt
  ) {
    const target = enemies.sort((left, right) => (me.ratsLoss[right.seat] ?? 0) - (me.ratsLoss[left.seat] ?? 0))[0];
    if (target && (me.ratsLoss[target.seat] ?? 0) > 0) {
      return { kind: "useHero", hero: Hero.RatTamer, target: target.seat };
    }
  }
  // Wallwalk makes the next raid free, past the Strongboxes: armed just before it.
  if (ready(me, Hero.Pilferer, now) && !me.wallwalk && me.attackReadyAt[AttackKind.Raid] <= now + 5) {
    return { kind: "useHero", hero: Hero.Pilferer, target: -1 };
  }
  return null;
}

/** Hires the next hero of the race's plan, once the bot can afford it comfortably. */
function nextHire(view: MatchView, me: SeatView, now: number, chosen?: Hero[]): BotAction | null {
  if (!isOpen(me, OpenHeroes) || me.hireCost <= 0 || me.stock < 1.2 * me.hireCost || view.endAt - now < 75) return null;
  const plan = chosen ?? heroPlan[(me.race in heroPlan ? me.race : Race.Gnome) as Race];
  const hero = plan.find((candidate) => (me.heroes[candidate]?.level ?? 0) === 0);
  return hero === undefined ? null : { kind: "hire", hero };
}

/** Levels up a hired hero once the bot is rich and the match long enough. */
function nextLevel(view: MatchView, me: SeatView, now: number, chosen?: Hero[]): BotAction | null {
  if (view.endAt - now < 90) return null;
  const plan = chosen ?? heroPlan[(me.race in heroPlan ? me.race : Race.Gnome) as Race];
  for (const hero of plan) {
    const state = me.heroes[hero];
    if (state && state.level > 0 && state.levelCost > 0 && me.stock >= 3 * state.levelCost) {
      return { kind: "levelUp", hero };
    }
  }
  return null;
}

/**
 * The share of what an attack would take that a player keeps by chasing the
 * intruders, judged on the attacks they took in this match; one half before
 * any. A player who chases everything at once is not worth attacking.
 */
export function guardOf(view: MatchView, seat: number): number {
  let took = 0;
  let could = 0;
  for (const intrusion of view.intrusions ?? []) {
    if (intrusion.to !== seat || intrusion.overAt === 0) continue;
    took += intrusion.taken;
    could += intrusion.potential;
  }
  return could > 0 ? 1 - took / could : 0.5;
}

function bestAttack(
  view: MatchView,
  me: SeatView,
  now: number,
  margin = attackMargin,
  traps = false,
): BotAction | null {
  if (me.inFlight >= view.maxInFlight) return null;
  let best: { value: number; action: BotAction } | null = null;
  let through = 0.5;
  // An attack is worth what it takes, and the taps a target spends to chase it, which it does not mine.
  const consider = (value: number, cost: number, action: BotAction) => {
    value = value * through + (cost * view.chaseShareBP * (1 - through)) / 10_000;
    if (value < margin * cost) return;
    if (!best || value - cost > best.value) best = { value: value - cost, action };
  };
  for (const enemy of view.players ?? []) {
    if (enemy.team === me.team || enemy.surrendered) continue;
    // What the enemy lets through, by what it did with the attacks it took.
    through = 1 - guardOf(view, enemy.seat);

    // Raid: thieves take part of the unprotected stock; it counts only if they reach the bridge before the end.
    const raidCost = me.attackCost[AttackKind.Raid];
    const raidArrive = now + me.attackTravel[AttackKind.Raid];
    if (
      mayAttack(me, AttackKind.Raid) &&
      me.attackReadyAt[AttackKind.Raid] <= now &&
      me.stock >= raidCost &&
      raidArrive + enemy.thievesRun < view.endAt &&
      raidArrive >= enemy.raidShieldUntil
    ) {
      consider(2 * (me.raidLoot[enemy.seat] ?? 0), raidCost, {
        kind: "attack",
        target: enemy.seat,
        attack: AttackKind.Raid,
      });
    }

    // Cave-in: take a building out of the enemy's mine for a while; what they lose counts as much as a gain.
    const caveCost = me.attackCost[AttackKind.CaveIn];
    const caveArrive = now + me.attackTravel[AttackKind.CaveIn];
    if (
      mayAttack(me, AttackKind.CaveIn) &&
      me.attackReadyAt[AttackKind.CaveIn] <= now &&
      me.stock >= caveCost &&
      caveArrive < view.endAt
    ) {
      const lasts = Math.min(view.caveInDuration, view.endAt - caveArrive);
      consider((me.caveInLoss[enemy.seat] ?? 0) * lasts, caveCost, {
        kind: "attack",
        target: enemy.seat,
        attack: AttackKind.CaveIn,
      });
    }

    // Rats: divert part of the enemy's production for a while; it swings twice what they bring.
    const ratsCost = me.attackCost[AttackKind.Rats];
    const ratsArrive = now + me.attackTravel[AttackKind.Rats];
    if (
      mayAttack(me, AttackKind.Rats) &&
      me.attackReadyAt[AttackKind.Rats] <= now &&
      me.stock >= ratsCost &&
      ratsArrive < view.endAt
    ) {
      const lasts = Math.min(view.ratsDuration, view.endAt - ratsArrive);
      consider(2 * (me.ratsLoss[enemy.seat] ?? 0) * lasts, ratsCost, {
        kind: "attack",
        target: enemy.seat,
        attack: AttackKind.Rats,
      });
    }
    // The Quake: its tremors cut half of what their buildings mine while they stay.
    const quakeArrive = now + me.quakeTravel;
    if (
      me.workshop &&
      me.quakeCost > 0 &&
      me.quakeReadyAt <= now &&
      me.stock >= me.quakeCost &&
      quakeArrive < view.endAt
    ) {
      const lasts = Math.min(me.quakeLasts, view.endAt - quakeArrive);
      consider((me.quakeLoss[enemy.seat] ?? 0) * lasts, me.quakeCost, {
        kind: "attack",
        target: enemy.seat,
        attack: AttackKind.Quake,
      });
    }
    // A trap: it cuts their mining while it stays. Strong ones are cleared sooner, long ones stay: the bot weighs its guess.
    const trapArrive = now + me.trapTravel;
    if (
      traps &&
      mayAttack(me, AttackKind.Trap) &&
      me.trapReadyAt <= now &&
      me.stock >= me.trapCost &&
      trapArrive < view.endAt
    ) {
      const guard = 1 - through;
      for (const [setting, trap] of view.trapSettings.entries()) {
        const lasts = Math.min(trap.lasts, view.endAt - trapArrive);
        const held = Math.min(0.95, guard * Math.sqrt(10_000 / trap.tapsBP)); // fewer taps, cleared more
        const cut = me.trapLoss[enemy.seat]?.[setting] ?? 0;
        const saved = through;
        through = 1 - held;
        consider(cut * lasts, me.trapCost, { kind: "attack", target: enemy.seat, attack: AttackKind.Trap, setting });
        through = saved;
      }
    }
  }
  // Interception: part of a convoy of the other team, if the bot can get there first.
  for (const convoy of view.incoming ?? []) {
    const receiver = view.players?.[convoy.to];
    if (convoy.kind !== AttackKind.Convoy || !receiver || receiver.team === me.team) continue;
    if (!mayAttack(me, AttackKind.Intercept)) continue;
    if (me.interceptReadyAt > now || me.stock < me.interceptCost || now + me.interceptTravel >= convoy.arriveAt)
      continue;
    through = 1; // nobody chases an interception
    // Stolen from them, gained by the bot.
    consider(2 * (convoy.interceptGems ?? 0), me.interceptCost, { kind: "intercept", convoy: convoy.id });
  }
  return best ? (best as { action: BotAction }).action : null;
}

/**
 * A Guard post for a bot attacked often: one more after every three
 * attacks it took, up to 3, when it is rich enough and 90 s are left at least.
 */
function guardPost(view: MatchView, me: SeatView, now: number): BotAction | null {
  const cost = me.nextCost[Building.GuardPost] ?? 0;
  const owned = me.buildings[Building.GuardPost] ?? 0;
  const taken = (view.intrusions ?? []).filter((intrusion) => intrusion.to === me.seat).length;
  if (
    !isOpen(me, 1 << Building.GuardPost) ||
    cost <= 0 ||
    owned >= Math.floor(taken / 3) ||
    me.stock < 3 * cost ||
    view.endAt - now < 90
  ) {
    return null;
  }
  return { kind: "build", building: Building.GuardPost };
}

/**
 * The workshop's boosts that pay: Gem Fever when the taps it adds,
 * at the bot's pace, beat its price, Overdrive when the buildings' extra
 * mining does; both with time left to work. The Crystal Shield waits for an
 * attack (defend).
 */
function boostNow(view: MatchView, me: SeatView, now: number, tapping: number): BotAction | null {
  if (!me.workshop) return null;
  for (const [boost, pace] of [
    [Boost.GemFever, tapping],
    [Boost.Overdrive, 1],
  ] as const) {
    const state = me.boosts[boost];
    if (!state || state.cost <= 0 || state.readyAt > now || state.until > now || me.stock < state.cost) continue;
    if (view.endAt - now < state.lasts) continue;
    if ((me.boostGain[boost] ?? 0) * pace >= 1.3 * state.cost) return { kind: "boost", boost };
  }
  return null;
}

function bestBuilding(view: MatchView, me: SeatView, now: number): BotAction | null {
  const remaining = view.endAt - now;
  let best: { score: number; action: BotAction } | null = null;
  const consider = (cost: number, gain: number, action: BotAction) => {
    if (cost <= 0 || gain <= 0 || me.stock < cost) return;
    const payback = cost / gain; // seconds
    if (payback * paybackMargin >= remaining) return;
    const score = gain / cost;
    if (!best || score > best.score) best = { score, action };
  };
  for (const building of [Building.Prospector, Building.MineShaft, Building.CrystalForge, Building.DeepDrill]) {
    if (isOpen(me, 1 << building))
      consider(me.nextCost[building] ?? 0, me.buildingGain[building] ?? 0, { kind: "build", building });
  }
  // The workshop's crafts: a kind of mine mines 50 % more, once.
  if (me.workshop) {
    for (const craft of [Craft.Lanterns, Craft.Rails, Craft.Bellows]) {
      consider(me.craftCost[craft] ?? 0, me.craftGain[craft] ?? 0, { kind: "craft", craft });
    }
  }
  // A tap upgrade is worth its extra gems per tap at the bot's tapping rate.
  for (const upgrade of [Upgrade.Pickaxe, Upgrade.Instinct]) {
    if (!isOpen(me, upgrade === Upgrade.Pickaxe ? OpenPickaxe : OpenInstinct)) continue;
    const extra = ((me.tapGainAfter[upgrade] ?? 0) - me.tapGain) * view.maxTapsPerSecond;
    consider(me.upgradeCost[upgrade] ?? 0, extra, { kind: "upgrade", upgrade });
  }
  if (best) return (best as { action: BotAction }).action;

  // A strongbox once the hoard is worth protecting and nothing better is left.
  const boxCost = me.nextCost[Building.Strongbox] ?? 0;
  const enemiesCanRaid = (view.players ?? []).some((player) => player.team !== me.team);
  if (
    enemiesCanRaid &&
    isOpen(me, 1 << Building.Strongbox) &&
    boxCost > 0 &&
    me.stock >= 4 * boxCost &&
    me.protection < 4_500 &&
    remaining > 60
  ) {
    return { kind: "build", building: Building.Strongbox };
  }
  // The Reinforced Strongboxes once the hoard is big: the last raids of a long match take the most.
  const reinforce = me.craftCost[Craft.ReinforcedStrongboxes] ?? 0;
  if (
    me.workshop &&
    enemiesCanRaid &&
    reinforce > 0 &&
    (me.buildings[Building.Strongbox] ?? 0) >= 2 &&
    me.stock >= 4 * reinforce &&
    remaining > 60
  ) {
    return { kind: "craft", craft: Craft.ReinforcedStrongboxes };
  }
  return null;
}

// A seat as the view shows it: its stock and
// production, and every price, gain and estimate the app and the bots read,
// so that neither carries a copy of the rules. Races stay secret, and these
// numbers at 0, until the lobby is full.

import {
  AttackKind,
  Boost,
  Building,
  Fork,
  Hero,
  NoChase,
  NoTap,
  Upgrade,
  type HeroView,
  type Race,
  type SeatView,
} from "@kingofthemine/core";
import * as R from "../rules.ts";
import { huntable, nextGuardTick } from "./intrusions.ts";
import { Stat } from "./log.ts";
import { producedBy } from "./production.ts";
import {
  baseRateOf,
  boostOn,
  boostUntil,
  buildingPriceOf,
  buildingsRateOf,
  clickGain,
  craftsOf,
  disabled,
  inFever,
  instinctBase,
  modsOf,
  pathsOf,
  protectionOf,
  rateOf,
  reinforced,
} from "./seat.ts";
import {
  ACTION_CAVEIN,
  ACTION_DECOY,
  ACTION_INTERCEPT,
  ACTION_QUAKE,
  ACTION_RAID,
  ACTION_RATS,
  ACTION_SEND,
  ACTION_TRAP,
  type MatchState,
  type SeatState,
} from "./state.ts";
import { closedByLevel } from "./story.ts";
import { end, pace, racePublic, seatIndex } from "./time.ts";

/** Seat s, number `seat`, as the view shows it at t. */
export function seatView(m: MatchState, seat: number, s: SeatState, t: number, running: boolean): SeatView {
  const revealed = racePublic(m);
  const race = s.race;
  const current = rateOf(s, t);
  const buildings: number[] = [];
  const costs: number[] = [];
  const milestones: number[] = [];
  const nextMilestones: number[] = [];
  const gains: number[] = [];
  for (let b = Building.Burrow; b < R.NumBuildings; b++) {
    const n = b === Building.Burrow ? 1 : (s.buildings[b] ?? 0);
    buildings.push(n);
    milestones.push(R.milestone(b, n));
    nextMilestones.push(R.nextMilestone(b, n));
    // The Deep Drill only where the workshop opens: elsewhere, no price and no gain.
    if (b === Building.Burrow || !revealed || (b === Building.DeepDrill && (m.level || !R.workshopOpen(m.length)))) {
      costs.push(0);
      gains.push(0);
    } else {
      costs.push(buildingPriceOf(m, s, b, n, t));
      const more = [...s.buildings];
      more[b] = n + 1;
      gains.push(baseRateOf(s, more) - baseRateOf(s));
    }
  }
  let ratsCost = 0;
  let raidCost = 0;
  let caveInCost = 0;
  let protection = 0;
  let protectionNext = 0;
  let ratsTravel = 0;
  let raidTravel = 0;
  let caveInTravel = 0;
  let gain = 0;
  let pickaxeNext = 0;
  let instinctNext = 0;
  if (revealed) {
    protection = protectionOf(s);
    protectionNext = R.strongboxProtection(race, s.buildings[Building.Strongbox]! + 1, reinforced(s));
    ratsTravel = R.travel(AttackKind.Rats, race, pace(m));
    raidTravel = R.travel(AttackKind.Raid, race, pace(m));
    caveInTravel = R.travel(AttackKind.CaveIn, race, pace(m));
    gain = clickGain(m, s, t);
    const rush = t >= end(m) - R.FinalRushSeconds;
    pickaxeNext = R.clickGain(
      race,
      s.upgrades[Upgrade.Pickaxe]! + 1,
      s.upgrades[Upgrade.Instinct]!,
      instinctBase(s, t),
      pathsOf(s),
      rush,
      inFever(s, t),
      modsOf(s).tapBP,
    );
    instinctNext = R.clickGain(
      race,
      s.upgrades[Upgrade.Pickaxe]!,
      s.upgrades[Upgrade.Instinct]! + 1,
      instinctBase(s, t),
      pathsOf(s),
      rush,
      inFever(s, t),
      modsOf(s).tapBP,
    );
    ratsCost = R.attackCost(AttackKind.Rats, race, current);
    // With Wallwalk armed, the next raid is free.
    raidCost = s.wallwalk ? 0 : R.attackCost(AttackKind.Raid, race, current);
    caveInCost = R.attackCost(AttackKind.CaveIn, race, current);
  }
  const hired = R.heroCount(s.heroes);
  return {
    seat,
    playerId: s.playerId,
    name: s.name,
    team: s.team,
    race: revealed ? race : -1,
    revealed,
    ...(s.skins ? { skins: { ...s.skins } } : {}),
    ...(s.decorations ? { decorations: { ...s.decorations } } : {}),
    ...(s.emotesOwned ? { emotesOwned: [...s.emotesOwned] } : {}),
    ...(s.bot ? { bot: true } : {}),
    surrendered: s.surrendered,
    stock: s.stock,
    produced: s.produced,
    rate: running ? current : 0,
    nextChangeAt: nextChange(m, s, t),
    buildings,
    nextCost: costs,
    milestone: milestones,
    nextMilestone: nextMilestones,
    buildingGain: gains,
    protection,
    protectionNext,
    ratsLoss: m.seats.map((target) => ratsEstimate(m, s, target, t)),
    raidLoot: m.seats.map((target) => raidEstimate(m, s, target, t)),
    attackTravel: [ratsTravel, raidTravel, caveInTravel],
    caveInLoss: m.seats.map((target) => caveInEstimate(m, s, target, t)),
    clickGain: gain,
    clickGainAfter: [pickaxeNext, instinctNext],
    paths: [...pathsOf(s)],
    forkOpen: Array.from(
      { length: R.NumForks },
      (_, f) => running && pathsOf(s)[f] === 0 && R.forkReached(f, s.buildings, s.upgrades),
    ),
    pathGain: revealed ? pathGains(m, s, instinctBase(s, t)) : Array.from({ length: R.NumForks }, () => [0, 0]),
    minedAt: s.minedAt,
    mineBank: s.mineBank,
    mined: s.tally?.[Stat.HandMined] ?? 0,
    upgrades: [s.upgrades[0]!, s.upgrades[1]!],
    upgradeCost: [
      R.lengthPrice(pace(m), R.upgradeCost(Upgrade.Pickaxe, s.upgrades[0]!)),
      R.lengthPrice(pace(m), R.upgradeCost(Upgrade.Instinct, s.upgrades[1]!)),
    ],
    attackCost: [ratsCost, raidCost, caveInCost],
    attackReadyAt: [s.cooldowns[ACTION_RATS]!, s.cooldowns[ACTION_RAID]!, s.cooldowns[ACTION_CAVEIN] ?? 0],
    sendReadyAt: s.cooldowns[ACTION_SEND] ?? 0,
    trapCost: revealed ? R.attackCost(AttackKind.Trap, race, current) : 0,
    trapReadyAt: s.cooldowns[ACTION_TRAP] ?? 0,
    trapTravel: revealed ? R.travel(AttackKind.Trap, race, pace(m)) : 0,
    trapTaps: m.seats.map((target) => trapEstimate(m, s, target, t)),
    interceptCost: revealed ? R.attackCost(AttackKind.Intercept, race, current) : 0,
    interceptReadyAt: s.cooldowns[ACTION_INTERCEPT] ?? 0,
    interceptTravel: revealed ? R.travel(AttackKind.Intercept, race, pace(m)) : 0,
    decoyCost: revealed ? R.decoyCost(current) : 0,
    decoyReadyAt: s.cooldowns[ACTION_DECOY] ?? 0,
    ...workshopView(m, s, t, revealed, current),
    inFlight: s.inFlight,
    tapPower: R.tapPower(race, s.heroes),
    thievesRun: R.thievesRun(pace(m), -1 as Race, s.heroes),
    raidShieldUntil: s.raidShieldUntil,
    effects: s.effects.map((effect) => ({ ...effect })),
    hireCost: revealed && hired < R.MaxHeroes ? R.lengthPrice(pace(m), R.hireCost(hired)) : 0,
    wallwalk: s.wallwalk,
    heroes: Array.from({ length: R.NumHeroes }, (_, hero) => heroView(m, s, hero as Hero, revealed, t)),
    heroLocks: [...(s.heroLocks ?? [0, 0, 0, 0, 0, 0])],
    ...(m.level
      ? {
          allowed: {
            open: m.level.open,
            attacks: s.bot ? m.level.botAttacks : m.level.attacks,
            tap: !closedByLevel(m, s, NoTap),
            chase: !closedByLevel(m, s, NoChase),
          },
        }
      : {}),
  };
}

/** What each path would give seat s now, its Instinct sharing `tapBase`: see SeatView.pathGain. */
function pathGains(m: MatchState, s: SeatState, tapBase: number): number[][] {
  const paths = pathsOf(s);
  const race = s.race;
  const pickaxe = s.upgrades[Upgrade.Pickaxe]!;
  const instinct = s.upgrades[Upgrade.Instinct]!;
  const prospectors = s.buildings[Building.Prospector] ?? 0;
  /** Seat s's paths with `path` at fork `fork`. */
  const at = (fork: Fork, path: number) => paths.map((taken, f) => (f === fork ? path : taken));
  const tap = (choice: R.Paths, rush = false) =>
    R.clickGain(race, pickaxe, instinct, tapBase, choice, rush, false, modsOf(s).tapBP);
  const mines = (choice: R.Paths) => baseRateOf(s, s.buildings, choice);
  const prospector = (choice: R.Paths) =>
    R.modded(
      R.lengthPrice(pace(m), R.buildingCost(Building.Prospector, prospectors, race, s.heroes, choice)),
      modsOf(s).buildBP,
    );
  return [
    [
      mines(at(Fork.Prospectors, 1)) - mines(at(Fork.Prospectors, 0)),
      prospector(at(Fork.Prospectors, 0)) - prospector(at(Fork.Prospectors, 2)),
    ],
    [tap(at(Fork.Pickaxe, 1)) - tap(at(Fork.Pickaxe, 0)), tap(at(Fork.Pickaxe, 2)) - tap(at(Fork.Pickaxe, 0))],
    [
      tap(at(Fork.Instinct, 1)) - tap(at(Fork.Instinct, 0)),
      tap(at(Fork.Instinct, 2), true) - tap(at(Fork.Instinct, 0)),
    ],
  ];
}

/** A hero of seat s: its level and timers, and its passive and active at its level (level 1 before it is hired), then at the next. */
function heroView(m: MatchState, s: SeatState, hero: Hero, revealed: boolean, t: number): HeroView {
  const level = s.heroes[hero]!;
  const shown = level === 0 ? 1 : level;
  const next = Math.min(shown + 1, R.MaxHeroLevel);
  return {
    level,
    readyAt: s.heroReadyAt[hero]!,
    until: s.heroUntil[hero]!,
    levelCost: level > 0 && level < R.MaxHeroLevel ? R.lengthPrice(pace(m), R.heroLevelCost(level, hero)) : 0,
    passive: R.heroPassive(hero, shown),
    passiveNext: R.heroPassive(hero, next),
    duration: R.heroDuration(hero, shown, pace(m)),
    durationNext: R.heroDuration(hero, next, pace(m)),
    cooldown: R.heroCooldown(hero, shown, pace(m)),
    cooldownNext: R.heroCooldown(hero, next, pace(m)),
    value: revealed ? activeValue(m, s, hero, shown, t) : 0,
  };
}

/**
 * What a hero's active would give seat s now, at level `shown`: what
 * Overtime adds each second, what the Automaton mines each second, or the
 * intruders a Hunt would chase; 0 for the others.
 */
function activeValue(m: MatchState, s: SeatState, hero: Hero, shown: number, t: number): number {
  switch (hero) {
    case Hero.Foreman: {
      // Nothing while Overdrive doubles the buildings: the two do not add up.
      if (boostOn(s, Boost.Overdrive, t)) return 0;
      const heroes = [...s.heroes];
      heroes[hero] = shown;
      return buildingsRateOf(s, heroes);
    }
    case Hero.Engineer:
      return R.AutomatonClicksPerSecond * clickGain(m, s, t);
    case Hero.FerretBreeder:
      return huntable(m, s, t).length;
    default:
      return 0;
  }
}

/** What a raid launched at t by `from` would steal from `to`: its stock projected to the arrival, defenses at their current state. */
function raidEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  const more = producedBy(m, to, t + R.travel(AttackKind.Raid, from.race, pace(m))).amount;
  const cost = R.attackCost(AttackKind.Raid, from.race, rateOf(from, t));
  const protection = from.wallwalk ? 0 : protectionOf(to);
  return R.raidLoot(to.stock + more, protection, from.race, from.heroes, cost);
}

/** The taps `to` would need to clear a trap from `from` set now, for each setting: as its health is set when it lands. */
function trapEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number[] {
  if (from.team === to.team || !racePublic(m)) return [];
  const cost = R.attackCost(AttackKind.Trap, from.race, rateOf(from, t));
  const power = R.tapPower(to.race, to.heroes);
  const targetTap = clickGain(m, to, t, false, false);
  return Array.from({ length: R.NumTrapSettings }, (_, setting) => {
    const health = R.intruderTaps(AttackKind.Trap, cost, targetTap, R.trapSetting(setting, pace(m)).tapsBP) * R.BP;
    return Math.ceil(health / power);
  });
}

/** The production a cave-in from `from` would disable in `to`'s mine if it landed now. */
function caveInEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  return R.caveIn(to.race, to.buildings, disabled(to, t), to.heroes, pathsOf(to), craftsOf(to), modsOf(to).prodBP).loss;
}

/** What a Quake from `from` would cut each second from `to` if it landed now. */
function quakeEstimate(m: MatchState, from: SeatState, to: SeatState): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  return R.applyBP(buildingsRateOf(to), R.quakeCutBP);
}

/** The production a wave of Rats from `from` would divert from `to` if it landed now. */
function ratsEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  return R.ratsDiversion(rateOf(to, t), from.heroes);
}

/**
 * What boost b would bring seat s if used now: Gem Fever the extra
 * of its taps at the full rate while it works, Overdrive the buildings'
 * extra mining (nothing while Overtime runs); 0 for the Crystal Shield.
 */
function boostGain(m: MatchState, s: SeatState, b: Boost, t: number): number {
  switch (b) {
    case Boost.GemFever: {
      const feverTap = R.clickGain(
        s.race,
        s.upgrades[Upgrade.Pickaxe]!,
        s.upgrades[Upgrade.Instinct]!,
        instinctBase(s, t),
        pathsOf(s),
        false,
        true,
        modsOf(s).tapBP,
      );
      return R.boostLasts(b) * R.MaxClicksPerSecond * Math.max(0, feverTap - clickGain(m, s, t, false));
    }
    case Boost.Overdrive:
      return t < s.heroUntil[Hero.Foreman]! ? 0 : R.boostLasts(b) * buildingsRateOf(s);
    default:
      return 0;
  }
}

/** The workshop's part of seat s's view: closed in 3 minutes and in a story level, where every price is 0. */
function workshopView(m: MatchState, s: SeatState, t: number, revealed: boolean, current: number) {
  const open = revealed && !m.level && R.workshopOpen(m.length);
  const crafts = [...craftsOf(s)];
  const boosts = [Boost.GemFever, Boost.Overdrive, Boost.CrystalShield];
  return {
    workshop: open,
    crafts,
    craftCost: crafts.map((done, c) => (open && done === 0 ? R.lengthPrice(pace(m), R.craftCost(c)) : 0)),
    craftGain: crafts.map((_, c) =>
      open ? R.craftGain(c, s.race, s.buildings, s.heroes, pathsOf(s), craftsOf(s)) : 0,
    ),
    protectionReinforced: revealed ? R.strongboxProtection(s.race, s.buildings[Building.Strongbox] ?? 0, true) : 0,
    boosts: boosts.map((b) => ({
      cost: open ? R.boostCost(b, current) : 0,
      readyAt: s.boostReadyAt?.[b] ?? 0,
      until: boostOn(s, b, t) ? boostUntil(s, b) : 0,
      lasts: R.boostLasts(b),
      cooldown: R.boostCooldown(b),
    })),
    boostGain: boosts.map((b) => (open ? boostGain(m, s, b, t) : 0)),
    quakeCost: open ? R.attackCost(AttackKind.Quake, s.race, current) : 0,
    quakeReadyAt: s.cooldowns[ACTION_QUAKE] ?? 0,
    quakeTravel: open ? R.travel(AttackKind.Quake, s.race, pace(m)) : 0,
    quakeLasts: R.quakeLasts(pace(m)),
    quakeLoss: m.seats.map((target) => (open ? quakeEstimate(m, s, target) : 0)),
  };
}

/** The next time the stock or production of seat s changes other than by its rate. */
function nextChange(m: MatchState, s: SeatState, t: number): number {
  let next = end(m);
  const consider = (at: number) => {
    if (at > t && (next === 0 || at < next)) next = at;
  };
  for (const effect of s.effects) {
    consider(effect.start);
    consider(effect.end);
  }
  if (m.events.length > 0) consider(m.events[0]!.arrive);
  // Guard posts chase rats and traps; thieves reaching the bridge bring their attacker gems.
  consider(nextGuardTick(m));
  const seat = seatIndex(m, s);
  for (const intrusion of m.intrusions ?? [])
    if (intrusion.overAt === 0 && intrusion.kind === AttackKind.Raid && intrusion.from === seat)
      consider(intrusion.until);
  return next;
}

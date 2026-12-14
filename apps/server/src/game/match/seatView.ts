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
  type SeatView,
} from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { huntable, nextGuardTick } from "./intrusions.ts";
import { Stat } from "./log.ts";
import { producedBy } from "./production.ts";
import {
  baseRateOf,
  boostOn,
  boostUntil,
  buildingPriceOf,
  buildingsRateOf,
  tapGain,
  craftsOf,
  disabled,
  inFever,
  modsOf,
  pathsOf,
  incomeOf,
  protectionOf,
  rateOf,
  reinforced,
  tapOf,
} from "./seat.ts";
import { CooldownSlot, type MatchState, type SeatState } from "./state.ts";
import { closedByLevel } from "./story.ts";
import { endOf, pace, racePublic, indexOfSeat } from "./time.ts";

/** The seat, number `seatIndex`, as the view shows it at `now`. */
export function seatView(
  match: MatchState,
  seatIndex: number,
  seat: SeatState,
  now: number,
  running: boolean,
): SeatView {
  const revealed = racePublic(match);
  const race = seat.race;
  const current = rateOf(match, seat, now);
  const income = incomeOf(match, seat, now);
  const hired = Rules.heroCount(seat.heroes);
  return {
    seat: seatIndex,
    playerId: seat.playerId,
    name: seat.name,
    team: seat.team,
    race: revealed ? race : -1,
    revealed,
    ...(seat.skins ? { skins: { ...seat.skins } } : {}),
    ...(seat.decorations ? { decorations: { ...seat.decorations } } : {}),
    ...(seat.emotesOwned ? { emotesOwned: [...seat.emotesOwned] } : {}),
    ...(seat.bot ? { bot: true } : {}),
    surrendered: seat.surrendered,
    stock: seat.stock,
    produced: seat.produced,
    rate: running ? current : 0,
    nextChangeAt: nextChange(match, seat, now),
    ...buildingsView(match, seat, now, revealed),
    ...(revealed ? racedView(match, seat, now, income) : secretRaceView),
    ratsLoss: match.seats.map((target) => ratsEstimate(match, seat, target, now)),
    raidLoot: match.seats.map((target) => raidEstimate(match, seat, target, now)),
    caveInLoss: match.seats.map((target) => caveInEstimate(match, seat, target, now)),
    paths: [...pathsOf(seat)],
    forkOpen: Array.from(
      { length: Rules.NumForks },
      (_, fork) =>
        running && pathsOf(seat)[fork] === 0 && Rules.forkReached(fork, seat.buildings, seat.upgrades, pace(match)),
    ),
    pathGain: revealed ? pathGains(match, seat, now) : Array.from({ length: Rules.NumForks }, () => [0, 0]),
    minedAt: seat.minedAt,
    mineBank: seat.mineBank,
    mineBankTaps: Rules.mulDiv(seat.mineBank, Rules.MaxTapsPerSecond, 1000),
    mined: seat.tally[Stat.HandMined]!,
    upgrades: [seat.upgrades[0]!, seat.upgrades[1]!],
    upgradeCost: [
      Rules.lengthPrice(pace(match), Rules.upgradeCost(Upgrade.Pickaxe, seat.upgrades[0]!)),
      Rules.lengthPrice(pace(match), Rules.upgradeCost(Upgrade.Instinct, seat.upgrades[1]!)),
    ],
    attackReadyAt: [
      seat.cooldowns[CooldownSlot.Rats]!,
      seat.cooldowns[CooldownSlot.Raid]!,
      seat.cooldowns[CooldownSlot.CaveIn]!,
    ],
    sendReadyAt: seat.cooldowns[CooldownSlot.Send]!,
    trapCost: revealed ? Rules.attackCost(AttackKind.Trap, race, income) : 0,
    trapReadyAt: seat.cooldowns[CooldownSlot.Trap]!,
    trapTravel: revealed ? Rules.travel(AttackKind.Trap, race, pace(match)) : 0,
    trapTaps: match.seats.map((target) => trapEstimate(match, seat, target, now)),
    trapLoss: match.seats.map((target) => trapLossEstimate(match, seat, target, now)),
    interceptCost: revealed ? Rules.attackCost(AttackKind.Intercept, race, income) : 0,
    interceptReadyAt: seat.cooldowns[CooldownSlot.Intercept]!,
    interceptTravel: revealed ? Rules.travel(AttackKind.Intercept, race, pace(match)) : 0,
    decoyCost: revealed ? Rules.decoyCost(current) : 0,
    decoyReadyAt: seat.cooldowns[CooldownSlot.Decoy]!,
    ...workshopView(match, seat, now, revealed, current),
    inFlight: seat.inFlight,
    // A Rock Golem's taps count more: secret, as the race, until the lobby is full.
    tapPower: revealed ? Rules.tapPower(race, seat.heroes) : 0,
    thievesRun: Rules.thievesRun(pace(match), seat.heroes),
    raidShieldUntil: seat.raidShieldUntil,
    effects: seat.effects.map((effect) => ({ ...effect })),
    hireCost: revealed && hired < Rules.MaxHeroes ? Rules.lengthPrice(pace(match), Rules.hireCost(hired)) : 0,
    wallwalk: seat.wallwalk,
    heroes: Array.from({ length: Rules.NumHeroes }, (_, hero) => heroView(match, seat, hero as Hero, revealed, now)),
    heroLocks: [...seat.heroLocks],
    ...(match.level
      ? {
          allowed: {
            open: match.level.open,
            attacks: seat.bot ? match.level.botAttacks : match.level.attacks,
            tap: !closedByLevel(match, seat, NoTap),
            chase: !closedByLevel(match, seat, NoChase),
          },
        }
      : {}),
  };
}

/** The seat's buildings (the Burrow counts 1), the price and the production of one more, and the milestones. */
function buildingsView(
  match: MatchState,
  seat: SeatState,
  now: number,
  revealed: boolean,
): Pick<SeatView, "buildings" | "nextCost" | "milestone" | "nextMilestone" | "buildingGain"> {
  const counts = Array.from({ length: Rules.NumBuildings }, (_, building) =>
    building === Building.Burrow ? 1 : (seat.buildings[building] ?? 0),
  );
  // Nothing to buy while races are secret, nor the Deep Drill where the workshop is closed.
  const forSale = (building: number) =>
    revealed &&
    building !== Building.Burrow &&
    !(building === Building.DeepDrill && (match.level || !Rules.workshopOpen(match.length)));
  const oneMore = (building: number, count: number) => {
    const more = [...seat.buildings];
    more[building] = count + 1;
    return baseRateOf(match, seat, more) - baseRateOf(match, seat);
  };
  return {
    buildings: counts,
    nextCost: counts.map((count, building) =>
      forSale(building) ? buildingPriceOf(match, seat, building, count, now) : 0,
    ),
    milestone: counts.map((count, building) => Rules.milestone(building, count, pace(match))),
    nextMilestone: counts.map((count, building) => Rules.nextMilestone(building, count, pace(match))),
    buildingGain: counts.map((count, building) => (forSale(building) ? oneMore(building, count) : 0)),
  };
}

/** What follows from the seat's race: its taps, its Strongboxes, the price and the travel of its attacks. */
type RacedView = Pick<
  SeatView,
  "protection" | "protectionNext" | "tapGain" | "tapGainAfter" | "attackCost" | "attackTravel"
>;

/** All 0 while races are secret. */
const secretRaceView: RacedView = {
  protection: 0,
  protectionNext: 0,
  tapGain: 0,
  tapGainAfter: [0, 0],
  attackCost: [0, 0, 0],
  attackTravel: [0, 0, 0],
};

/** What depends on the seat's race; `income` prices its attacks (incomeOf). */
function racedView(match: MatchState, seat: SeatState, now: number, income: number): RacedView {
  const race = seat.race;
  const rush = now >= endOf(match) - Rules.FinalRushSeconds;
  const tap = { ...tapOf(match, seat, now), rush, fever: inFever(seat, now) };
  const travel = (kind: AttackKind) => Rules.travel(kind, race, pace(match));
  return {
    protection: protectionOf(seat),
    protectionNext: Rules.strongboxProtection(race, seat.buildings[Building.Strongbox]! + 1, reinforced(seat)),
    tapGain: tapGain(match, seat, now),
    tapGainAfter: [
      Rules.tapGain(race, { ...tap, pickaxe: tap.pickaxe + 1 }),
      Rules.tapGain(race, { ...tap, instinct: tap.instinct + 1 }),
    ],
    attackCost: [
      Rules.attackCost(AttackKind.Rats, race, income),
      // With Wallwalk armed, the next raid is free.
      seat.wallwalk ? 0 : Rules.attackCost(AttackKind.Raid, race, income),
      Rules.attackCost(AttackKind.CaveIn, race, income),
    ],
    attackTravel: [travel(AttackKind.Rats), travel(AttackKind.Raid), travel(AttackKind.CaveIn)],
  };
}

/** What each path would give the seat at `now`: see SeatView.pathGain. */
function pathGains(match: MatchState, seat: SeatState, now: number): number[][] {
  const paths = pathsOf(seat);
  const race = seat.race;
  const prospectors = seat.buildings[Building.Prospector] ?? 0;
  const current = tapOf(match, seat, now);
  /** The seat's paths with `path` at fork `fork`. */
  const withPath = (fork: Fork, path: number) => paths.map((taken, index) => (index === fork ? path : taken));
  const tap = (choice: Rules.Paths, rush = false) => Rules.tapGain(race, { ...current, paths: choice, rush });
  const mines = (choice: Rules.Paths) => baseRateOf(match, seat, seat.buildings, choice);
  const prospector = (choice: Rules.Paths) =>
    Rules.modded(
      Rules.lengthPrice(pace(match), Rules.buildingCost(Building.Prospector, prospectors, race, seat.heroes, choice)),
      modsOf(seat).buildBP,
    );
  return [
    [
      mines(withPath(Fork.Prospectors, 1)) - mines(withPath(Fork.Prospectors, 0)),
      prospector(withPath(Fork.Prospectors, 0)) - prospector(withPath(Fork.Prospectors, 2)),
    ],
    [
      tap(withPath(Fork.Pickaxe, 1)) - tap(withPath(Fork.Pickaxe, 0)),
      tap(withPath(Fork.Pickaxe, 2)) - tap(withPath(Fork.Pickaxe, 0)),
    ],
    [
      tap(withPath(Fork.Instinct, 1)) - tap(withPath(Fork.Instinct, 0)),
      tap(withPath(Fork.Instinct, 2), true) - tap(withPath(Fork.Instinct, 0)),
    ],
  ];
}

/** A hero of the seat: its level and timers, and its passive and active at its level (level 1 before it is hired), then at the next. */
function heroView(match: MatchState, seat: SeatState, hero: Hero, revealed: boolean, now: number): HeroView {
  const level = seat.heroes[hero]!;
  const shown = level === 0 ? 1 : level;
  const next = Math.min(shown + 1, Rules.MaxHeroLevel);
  return {
    level,
    readyAt: seat.heroReadyAt[hero]!,
    until: seat.heroUntil[hero]!,
    // Overtime and the workshop's Overdrive do not add up: one waits for the other to end.
    blockedUntil: hero === Hero.Foreman && boostOn(seat, Boost.Overdrive, now) ? boostUntil(seat, Boost.Overdrive) : 0,
    levelCost:
      level > 0 && level < Rules.MaxHeroLevel ? Rules.lengthPrice(pace(match), Rules.heroLevelCost(level, hero)) : 0,
    passive: Rules.heroPassive(hero, shown),
    passiveNext: Rules.heroPassive(hero, next),
    duration: Rules.heroDuration(hero, shown, pace(match)),
    durationNext: Rules.heroDuration(hero, next, pace(match)),
    cooldown: Rules.heroCooldown(hero, shown, pace(match)),
    cooldownNext: Rules.heroCooldown(hero, next, pace(match)),
    value: revealed ? activeValue(match, seat, hero, shown, now) : 0,
  };
}

/**
 * What a hero's active would give the seat now, at level `shown`: what
 * Overtime adds each second, what the Automaton mines each second, or the
 * intruders a Hunt would chase; 0 for the others.
 */
function activeValue(match: MatchState, seat: SeatState, hero: Hero, shown: number, now: number): number {
  switch (hero) {
    case Hero.Foreman: {
      // Nothing while Overdrive works on the buildings: the two do not add up.
      if (boostOn(seat, Boost.Overdrive, now)) return 0;
      const heroes = [...seat.heroes];
      heroes[hero] = shown;
      return Rules.extraFrom(buildingsRateOf(match, seat, heroes), Rules.OvertimeBP);
    }
    case Hero.Engineer:
      return Rules.AutomatonClicksPerSecond * tapGain(match, seat, now);
    case Hero.FerretBreeder:
      return huntable(match, seat, now).length;
    default:
      return 0;
  }
}

/** What a raid launched at `now` by `from` would steal from `to`: its stock projected to the arrival, defenses at their current state. */
function raidEstimate(match: MatchState, from: SeatState, to: SeatState, now: number): number {
  if (from.team === to.team || !racePublic(match)) return 0;
  const more = producedBy(match, to, now + Rules.travel(AttackKind.Raid, from.race, pace(match))).amount;
  const cost = Rules.attackCost(AttackKind.Raid, from.race, incomeOf(match, from, now));
  const protection = from.wallwalk ? 0 : protectionOf(to);
  return Rules.raidLoot(to.stock + more, protection, from.race, from.heroes, cost);
}

/** The taps `to` would need to clear a trap from `from` set now, for each setting: as its health is set when it lands. */
function trapEstimate(match: MatchState, from: SeatState, to: SeatState, now: number): number[] {
  if (from.team === to.team || !racePublic(match)) return [];
  const cost = Rules.attackCost(AttackKind.Trap, from.race, incomeOf(match, from, now));
  const power = Rules.tapPower(to.race, to.heroes);
  const targetTap = tapGain(match, to, now, { rush: false, onCrystal: false });
  return Array.from({ length: Rules.NumTrapSettings }, (_, setting) => {
    const health =
      Rules.intruderTaps(AttackKind.Trap, cost, targetTap, Rules.trapSetting(setting, pace(match)).tapsBP) * Rules.BP;
    return Rules.divUp(health, power);
  });
}

/** What a trap from `from` would cut each second from `to` if it landed now, for each setting. */
function trapLossEstimate(match: MatchState, from: SeatState, to: SeatState, now: number): number[] {
  if (from.team === to.team || !racePublic(match)) return [];
  const rate = rateOf(match, to, now);
  return Array.from({ length: Rules.NumTrapSettings }, (_, setting) =>
    Rules.applyBP(rate, Rules.trapSetting(setting, pace(match)).cutBP),
  );
}

/** The production a cave-in from `from` would disable in `to`'s mine if it landed now. */
function caveInEstimate(match: MatchState, from: SeatState, to: SeatState, now: number): number {
  if (from.team === to.team || !racePublic(match)) return 0;
  return Rules.caveIn(
    to.race,
    to.buildings,
    disabled(to, now),
    to.heroes,
    pathsOf(to),
    craftsOf(to),
    modsOf(to).prodBP,
    pace(match),
  ).loss;
}

/** What a Quake from `from` would cut each second from `to` if it landed now. */
function quakeEstimate(match: MatchState, from: SeatState, to: SeatState): number {
  if (from.team === to.team || !racePublic(match)) return 0;
  return Rules.applyBP(buildingsRateOf(match, to), Rules.QuakeCutBP);
}

/** The production a wave of Rats from `from` would divert from `to` if it landed now. */
function ratsEstimate(match: MatchState, from: SeatState, to: SeatState, now: number): number {
  if (from.team === to.team || !racePublic(match)) return 0;
  return Rules.ratsDiversion(rateOf(match, to, now), from.heroes);
}

/**
 * What `boost` would bring the seat if used now: Gem Fever the extra
 * of its taps at the full rate while it works, Overdrive the buildings'
 * extra mining (nothing while Overtime runs); 0 for the Crystal Shield.
 */
function boostGain(match: MatchState, seat: SeatState, boost: Boost, now: number): number {
  switch (boost) {
    case Boost.GemFever: {
      const feverTap = Rules.tapGain(seat.race, { ...tapOf(match, seat, now), fever: true });
      return (
        Rules.boostLasts(boost) *
        Rules.MaxTapsPerSecond *
        Math.max(0, feverTap - tapGain(match, seat, now, { rush: false }))
      );
    }
    case Boost.Overdrive:
      return now < seat.heroUntil[Hero.Foreman]!
        ? 0
        : Rules.boostLasts(boost) * Rules.extraFrom(buildingsRateOf(match, seat), Rules.OverdriveBP);
    default:
      return 0;
  }
}

/** The workshop's part of the seat's view: closed in 3 minutes and in a story level, where every price is 0. */
function workshopView(match: MatchState, seat: SeatState, now: number, revealed: boolean, current: number) {
  const open = revealed && !match.level && Rules.workshopOpen(match.length);
  const crafts = [...craftsOf(seat)];
  const boosts = [Boost.GemFever, Boost.Overdrive, Boost.CrystalShield];
  return {
    workshop: open,
    crafts,
    craftCost: crafts.map((done, craft) =>
      open && done === 0 ? Rules.lengthPrice(pace(match), Rules.craftCost(craft)) : 0,
    ),
    craftGain: crafts.map((_, craft) =>
      open
        ? Rules.craftGain(craft, seat.race, seat.buildings, seat.heroes, pathsOf(seat), craftsOf(seat), pace(match))
        : 0,
    ),
    protectionReinforced: revealed
      ? Rules.strongboxProtection(seat.race, seat.buildings[Building.Strongbox] ?? 0, true)
      : 0,
    boosts: boosts.map((boost) => ({
      cost: open ? Rules.boostCost(boost, current) : 0,
      readyAt: seat.boostReadyAt[boost]!,
      until: boostOn(seat, boost, now) ? boostUntil(seat, boost) : 0,
      blockedUntil:
        boost === Boost.Overdrive && seat.heroUntil[Hero.Foreman]! > now ? seat.heroUntil[Hero.Foreman]! : 0,
      lasts: Rules.boostLasts(boost),
      cooldown: Rules.boostCooldown(boost),
    })),
    boostGain: boosts.map((boost) => (open ? boostGain(match, seat, boost, now) : 0)),
    quakeCost: open ? Rules.attackCost(AttackKind.Quake, seat.race, incomeOf(match, seat, now)) : 0,
    quakeReadyAt: seat.cooldowns[CooldownSlot.Quake]!,
    quakeTravel: open ? Rules.travel(AttackKind.Quake, seat.race, pace(match)) : 0,
    quakeLasts: Rules.quakeLasts(pace(match)),
    quakeLoss: match.seats.map((target) => (open ? quakeEstimate(match, seat, target) : 0)),
  };
}

/** The next time the stock or production of the seat changes other than by its rate. */
function nextChange(match: MatchState, seat: SeatState, now: number): number {
  let next = endOf(match);
  const consider = (at: number) => {
    if (at > now && (next === 0 || at < next)) next = at;
  };
  for (const effect of seat.effects) {
    consider(effect.start);
    consider(effect.end);
  }
  if (match.events.length > 0) consider(match.events[0]!.arrive);
  // Guard posts chase rats and traps; thieves reaching the bridge bring their attacker gems.
  consider(nextGuardTick(match));
  const seatIndex = indexOfSeat(match, seat);
  for (const intrusion of match.intrusions) {
    if (intrusion.overAt === 0 && intrusion.kind === AttackKind.Raid && intrusion.from === seatIndex) {
      consider(intrusion.until);
    }
  }
  return next;
}

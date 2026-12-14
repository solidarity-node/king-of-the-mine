// What a seat's state gives at a time t, through the rules of rules.ts: its
// production, what a tap mines, its prices, its protection and its boosts.
// The moves and the view both read them here, so that the price shown is the
// price paid.

import { Boost, Building, Craft, Upgrade } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import type { MatchState, SeatState } from "./state.ts";
import { endOf, pace } from "./time.ts";

/** The paths the seat took. */
export const pathsOf = (seat: SeatState): Rules.Paths => seat.paths;

/** The workshop's crafts the seat bought. */
export const craftsOf = (seat: SeatState): Rules.Crafts => seat.crafts;
export const reinforced = (seat: SeatState) => seat.crafts[Craft.ReinforcedStrongboxes]! > 0;

/** The share of the seat's hoard its Strongboxes keep from raids and the troll. */
export const protectionOf = (seat: SeatState) =>
  Rules.strongboxProtection(seat.race, seat.buildings[Building.Strongbox] ?? 0, reinforced(seat));

/** Until when the seat's boost works; 0 when it was never used. */
export const boostUntil = (seat: SeatState, boost: Boost) => seat.boostUntil[boost]!;
/** Whether the seat's boost works at `at`: from when it was used (boostUntil less its length) to boostUntil. */
export const boostOn = (seat: SeatState, boost: Boost, at: number) =>
  at < boostUntil(seat, boost) && at >= boostUntil(seat, boost) - Rules.boostLasts(boost);
/** Whether Gem Fever doubles the seat's taps at `at`. */
export const inFever = (seat: SeatState, at: number) => boostOn(seat, Boost.GemFever, at);

/** The seat's production at `at`, its effects included. */
export function rateOf(match: MatchState, seat: SeatState, at: number): number {
  return Rules.rateAt(baseRateOf(match, seat), seat.effects, at);
}

/** The seat's level multipliers, neutral outside a story level. */
export const modsOf = (seat: SeatState): Rules.SeatMods => seat.mods ?? Rules.noMods;

/** The seat's production before effects, its level's multiplier and the match's milestones included; with other buildings or paths, to compare. */
export function baseRateOf(
  match: MatchState,
  seat: SeatState,
  buildings = seat.buildings,
  paths = pathsOf(seat),
): number {
  return Rules.baseRate(seat.race, buildings, seat.heroes, paths, craftsOf(seat), modsOf(seat).prodBP, pace(match));
}

/** What the seat's buildings produce, the Burrow excluded, its level's multiplier included (with other heroes, to compare). */
export function buildingsRateOf(match: MatchState, seat: SeatState, heroes = seat.heroes): number {
  return Rules.buildingsRate(
    seat.race,
    seat.buildings,
    heroes,
    pathsOf(seat),
    craftsOf(seat),
    modsOf(seat).prodBP,
    pace(match),
  );
}

/** What the seat pays for `building` with `owned` of it already, its level's multiplier included: the price shown is the price paid. */
export function buildingPriceOf(
  match: MatchState,
  seat: SeatState,
  building: number,
  owned: number,
  at: number,
  paths = pathsOf(seat),
): number {
  const cost =
    building === Building.GuardPost
      ? Rules.guardPostCost(owned, incomeOf(match, seat, at))
      : Rules.lengthPrice(pace(match), Rules.buildingCost(building, owned, seat.race, seat.heroes, paths));
  return Rules.modded(cost, modsOf(seat).buildBP);
}

/**
 * The mining a tap's Instinct shares: what the buildings mine, less
 * what attacks take from them now (rats, traps, cave-ins). The boosts of the
 * player's own heroes (Overtime, Automaton) and the Burrow do not count.
 */
export function instinctBase(match: MatchState, seat: SeatState, at: number): number {
  let rate = buildingsRateOf(match, seat);
  for (const effect of seat.effects) {
    if (effect.start <= at && at < effect.end && effect.delta < 0) rate += effect.delta;
  }
  return Math.max(0, rate);
}

/** What a tap of the seat depends on at `at` (Rules.Tap): its upgrades, the mining its Instinct shares, its paths and its level's multiplier on the crystal; neither the Final Rush nor Gem Fever. */
export function tapOf(match: MatchState, seat: SeatState, at: number): Rules.Tap {
  return {
    pickaxe: seat.upgrades[Upgrade.Pickaxe]!,
    instinct: seat.upgrades[Upgrade.Instinct]!,
    rate: instinctBase(match, seat, at),
    paths: pathsOf(seat),
    tapBP: modsOf(seat).tapBP,
  };
}

/**
 * What a tap of the seat mines at `at`. With `rush` (the default), what lasts a
 * few seconds counts: the Final Rush in the last seconds, Gem Fever
 * while it works. With `onCrystal` (the default), a story level's
 * multiplier on the crystal counts. Intruders' health leaves both
 * out: a chase takes the same taps.
 */
export function tapGain(
  match: MatchState,
  seat: SeatState,
  at: number,
  { rush = true, onCrystal = true }: { rush?: boolean; onCrystal?: boolean } = {},
): number {
  return Rules.tapGain(seat.race, {
    ...tapOf(match, seat, at),
    rush: rush && at >= endOf(match) - Rules.FinalRushSeconds,
    fever: rush && inFever(seat, at),
    tapBP: onCrystal ? modsOf(seat).tapBP : Rules.BP,
  });
}

/**
 * What the prices of attacks and Guard posts follow: the seat's production,
 * and what its upgrades and paths add to its taps at the limit, so that a
 * player who lives on taps pays them as much as one who lives on mines. A
 * player who bought nothing pays as before; neither the Final Rush nor Gem
 * Fever counts.
 */
export function incomeOf(match: MatchState, seat: SeatState, at: number): number {
  const bare = Rules.tapGain(seat.race, { pickaxe: 0, instinct: 0, rate: 0, tapBP: modsOf(seat).tapBP });
  const added = Math.max(0, tapGain(match, seat, at, { rush: false }) - bare);
  return rateOf(match, seat, at) + added * Rules.MaxTapsPerSecond;
}

/** The copies of each building that cave-ins disable in the seat's mine at `at`. */
export function disabled(seat: SeatState, at: number): number[] {
  const out = new Array<number>(Rules.NumBuildings).fill(0);
  for (const effect of seat.effects) {
    if (effect.building !== undefined && effect.start <= at && at < effect.end) out[effect.building]!++;
  }
  return out;
}

/** Whether an effect is what Rats bring their owner: a gain from an attack (Overtime, the Automaton and Overdrive have no source). */
export const isRatsGain = (effect: Rules.Effect) => effect.delta > 0 && effect.source !== 0;

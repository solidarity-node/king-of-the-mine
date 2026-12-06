// What a seat's state gives at a time t, through the rules of rules.ts: its
// production, what a tap mines, its prices, its protection and its boosts.
// The moves and the view both read them here, so that the price shown is the
// price paid.

import { Boost, Building, Craft, Upgrade } from "@kingofthemine/core";
import * as R from "../rules.ts";
import type { MatchState, SeatState } from "./state.ts";
import { end, pace } from "./time.ts";

/** The paths seat s took. */
export const pathsOf = (s: SeatState): R.Paths => s.paths ?? R.noPaths;

/** The workshop's crafts seat s bought. */
export const craftsOf = (s: SeatState): R.Crafts => s.crafts ?? R.noCrafts;
export const reinforced = (s: SeatState) => (craftsOf(s)[Craft.ReinforcedStrongboxes] ?? 0) > 0;

/** The share of seat s's hoard its Strongboxes keep from raids and the troll. */
export const protectionOf = (s: SeatState) =>
  R.strongboxProtection(s.race, s.buildings[Building.Strongbox] ?? 0, reinforced(s));

/** Until when boost b of seat s works; 0 when it was never used. */
export const boostUntil = (s: SeatState, b: Boost) => s.boostUntil?.[b] ?? 0;
/** Whether boost b of seat s works at t: from when it was used (boostUntil less its length) to boostUntil. */
export const boostOn = (s: SeatState, b: Boost, t: number) =>
  t < boostUntil(s, b) && t >= boostUntil(s, b) - R.boostLasts(b);
/** Whether Gem Fever doubles seat s's taps at t. */
export const inFever = (s: SeatState, t: number) => boostOn(s, Boost.GemFever, t);

/** Seat s's production at t, its effects included. */
export function rateOf(s: SeatState, t: number): number {
  return R.rateAt(baseRateOf(s), s.effects, t);
}

/** Seat s's level multipliers, neutral outside a story level. */
export const modsOf = (s: SeatState): R.SeatMods => s.mods ?? R.noMods;

/** Seat s's production before effects, its level's multiplier included; with other buildings or paths, to compare. */
export function baseRateOf(s: SeatState, buildings = s.buildings, paths = pathsOf(s)): number {
  return R.baseRate(s.race, buildings, s.heroes, paths, craftsOf(s), modsOf(s).prodBP);
}

/** What seat s's buildings produce, the Burrow excluded, its level's multiplier included (with other heroes, to compare). */
export function buildingsRateOf(s: SeatState, heroes = s.heroes): number {
  return R.buildingsRate(s.race, s.buildings, heroes, pathsOf(s), craftsOf(s), modsOf(s).prodBP);
}

/** What seat s pays for building b with `owned` of it already, its level's multiplier included: the price shown is the price paid. */
export function buildingPriceOf(
  m: MatchState,
  s: SeatState,
  b: number,
  owned: number,
  t: number,
  paths = pathsOf(s),
): number {
  const cost =
    b === Building.GuardPost
      ? R.guardPostCost(owned, rateOf(s, t))
      : R.lengthPrice(pace(m), R.buildingCost(b, owned, s.race, s.heroes, paths));
  return R.modded(cost, modsOf(s).buildBP);
}

/**
 * The mining a tap's Instinct shares: what the buildings mine, less
 * what attacks take from them now (rats, traps, cave-ins). The boosts of the
 * player's own heroes (Overtime, Automaton) and the Burrow do not count.
 */
export function instinctBase(s: SeatState, t: number): number {
  let rate = buildingsRateOf(s);
  for (const effect of s.effects) if (effect.start <= t && t < effect.end && effect.delta < 0) rate += effect.delta;
  return Math.max(0, rate);
}

/** What a tap of seat s depends on at t (R.Tap): its upgrades, the mining its Instinct shares, its paths and its level's multiplier on the crystal; neither the Final Rush nor Gem Fever. */
export function tapOf(s: SeatState, t: number): R.Tap {
  return {
    pickaxe: s.upgrades[Upgrade.Pickaxe]!,
    instinct: s.upgrades[Upgrade.Instinct]!,
    rate: instinctBase(s, t),
    paths: pathsOf(s),
    tapBP: modsOf(s).tapBP,
  };
}

/**
 * What a tap of seat s mines at t. With `rush` (the default), what lasts a
 * few seconds counts: the Final Rush in the last seconds, Gem Fever
 * while it works. With `onCrystal` (the default), a story level's
 * multiplier on the crystal counts. Intruders' health leaves both
 * out: a chase takes the same taps.
 */
export function clickGain(
  m: MatchState,
  s: SeatState,
  t: number,
  { rush = true, onCrystal = true }: { rush?: boolean; onCrystal?: boolean } = {},
): number {
  return R.clickGain(s.race, {
    ...tapOf(s, t),
    rush: rush && t >= end(m) - R.FinalRushSeconds,
    fever: rush && inFever(s, t),
    tapBP: onCrystal ? modsOf(s).tapBP : R.BP,
  });
}

/** The copies of each building that cave-ins disable in seat s's mine at t. */
export function disabled(s: SeatState, t: number): number[] {
  const out = new Array<number>(R.NumBuildings).fill(0);
  for (const effect of s.effects)
    if (effect.building !== undefined && effect.start <= t && t < effect.end) out[effect.building]!++;
  return out;
}

/** Whether an effect is what Rats bring their owner: a gain from an attack (Overtime, the Automaton and Overdrive have no source). */
export const isRatsGain = (effect: R.Effect) => effect.delta > 0 && effect.source !== 0;

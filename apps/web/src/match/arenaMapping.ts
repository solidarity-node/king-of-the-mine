// The match, as the server computed it, turned into what the 3D arena draws
// (ArenaState, arena/arenaState.ts): the two sides with their miner, hoard,
// buildings, heroes and intruders, the attacks on the bridge, and the troll.
// Only comparisons of the clock with the view's times and straight-line
// progress: no rule of the game. Kept apart
// from ArenaView.tsx so the tests read it without React nor three.js.
import {
  AttackKind,
  Boost,
  Building,
  Hero,
  emoteLabel,
  emoteOf,
  heroActive,
  tapsToClear,
  trollAt,
  type IncomingAttack,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import type { ArenaState, FlyingAttack, HeroSpot, IntruderSpot, SideState } from "../arena/arenaState.ts";
import { minerOf, type CharacterKind } from "../arena/mascots.ts";
import { attackNames, percent, playerName, seconds, trapNames } from "../lib/names.ts";
import { activeWhy, hiredHeroes } from "./actions/heroRows.ts";
import type { ActionProps } from "./actions/rows.ts";
import { chaseKey, pendingOf, type Chases } from "./useChaseTaps.ts";

const heroKind: Record<Hero, CharacterKind> = {
  [Hero.Foreman]: "foreman",
  [Hero.Engineer]: "engineer",
  [Hero.RatTamer]: "ratTamer",
  [Hero.Pilferer]: "pilferer",
  [Hero.Sentinel]: "sentinel",
  [Hero.FerretBreeder]: "ferretBreeder",
};

/** How long a gesture of the shop's emotes plays on its mascot, in seconds. */
const gestureSeconds = 2.5;

/** How long a phrase stays in its bubble, over the arena, in seconds. */
export const bubbleSeconds = 6;

/** Whether a hero's active is working at `serverTime` (Overtime, Automaton, Return to Sender). */
const activeWorking = (seat: SeatView, hero: Hero, serverTime: number) => (seat.heroes[hero]?.until ?? 0) > serverTime;

/** Whether a boost of the workshop is working at `serverTime`. */
const boostWorking = (seat: SeatView, boost: Boost, serverTime: number) =>
  (seat.boosts?.[boost]?.until ?? 0) > serverTime;

/**
 * A seat's hired heroes on their pedestals: the ring fills during the
 * recharge, glows while the active works, and says why it cannot fire
 * (`whyNot`, null on the other island).
 */
export function heroSpots(
  seat: SeatView,
  serverTime: number,
  whyNot: ((hero: Hero) => string | null) | null,
): HeroSpot[] {
  return hiredHeroes(seat).map(({ hero, state }) => {
    const armed = hero === Hero.Pilferer && seat.wallwalk;
    const blocked = whyNot?.(hero) ?? null;
    const spot: HeroSpot = {
      hero,
      kind: heroKind[hero],
      state: "ready",
      share: 1,
      label: heroActive[hero],
      detail: "Ready",
    };
    if (state.until > serverTime || armed) {
      return {
        ...spot,
        state: "on",
        share: armed ? 1 : (state.until - serverTime) / Math.max(1, state.duration),
        detail: armed ? "Armed" : seconds(state.until - serverTime),
      };
    }
    if (state.readyAt > serverTime) {
      return {
        ...spot,
        state: "wait",
        share: 1 - (state.readyAt - serverTime) / Math.max(1, state.cooldown),
        detail: seconds(state.readyAt - serverTime),
      };
    }
    return blocked ? { ...spot, state: "wait", detail: blocked } : spot;
  });
}

/** One side of the arena: the miner, the hoard, the buildings, the heroes and what acts on them; `guardTapEvery` is the view's. */
export function sideOf(
  seat: SeatView,
  hoard: number,
  leads: boolean,
  serverTime: number,
  whyNot: ((hero: Hero) => string | null) | null,
  intruders: IntruderSpot[],
  guardTapEvery: number,
): SideState {
  const count = (building: Building) => seat.buildings[building] ?? 0;
  return {
    miner: minerOf(seat.race),
    hoard,
    buildings: {
      prospector: count(Building.Prospector),
      // The Deep Drill stands as a shaft until it has its own model.
      shaft: count(Building.MineShaft) + count(Building.DeepDrill),
      forge: count(Building.CrystalForge),
      box: count(Building.Strongbox),
      guard: count(Building.GuardPost),
    },
    heroes: heroSpots(seat, serverTime, whyNot),
    guardEvery: count(Building.GuardPost) > 0 && intruders.length > 0 ? guardTapEvery : 0,
    // Overdrive glows as the Foreman's Overtime, the Crystal Shield as the Sentinel's window.
    overtime: activeWorking(seat, Hero.Foreman, serverTime) || boostWorking(seat, Boost.Overdrive, serverTime),
    automaton: activeWorking(seat, Hero.Engineer, serverTime),
    shielded: activeWorking(seat, Hero.Sentinel, serverTime) || boostWorking(seat, Boost.CrystalShield, serverTime),
    intruders,
    leads,
    ...(seat.skins ? { skins: seat.skins } : {}),
    ...(seat.decorations ? { decorations: seat.decorations } : {}),
  };
}

/** The gesture a seat's mascot plays at `serverTime`: an emote of the shop said in the last moments. */
export function gestureOf(view: MatchView, seat: number, serverTime: number): string | null {
  const said = (view.emotes ?? [])
    .filter((emote) => emote.seat === seat && serverTime - emote.at < gestureSeconds)
    .at(-1);
  return (said && emoteOf(said.emote)?.gesture) || null;
}

/**
 * What a seat said last, while its bubble shows at `serverTime`, signed
 * `name`; null when it said nothing lately. `key` changes with each new
 * phrase, so the bubble pops in again.
 */
export function sayingOf(view: MatchView, seat: number, serverTime: number, name: string): SideState["saying"] {
  const said = (view.emotes ?? [])
    .filter((emote) => emote.seat === seat && serverTime - emote.at < bubbleSeconds)
    .reduce<{ at: number; emote: number } | null>((last, emote) => (last && last.at > emote.at ? last : emote), null);
  return said ? { name, text: emoteLabel(said.emote), key: `${said.at}-${said.emote}` } : null;
}

const buildingModel: Partial<Record<Building, "prospector" | "shaft" | "forge">> = {
  [Building.Prospector]: "prospector",
  [Building.MineShaft]: "shaft",
  [Building.CrystalForge]: "forge",
};

/** How the arena draws an intruder: rats, a thief, a trap, or the rocks of a cave-in (and the tremors of a quake). */
export function intruderKind(kind: AttackKind): IntruderSpot["kind"] {
  if (kind === AttackKind.Rats) return "rat";
  if (kind === AttackKind.Raid) return "thief";
  if (kind === AttackKind.Trap) return "trap";
  return "rock";
}

/** How the bridge draws an attack on its way. */
export function bridgeKind(kind: AttackKind): FlyingAttack["kind"] {
  if (kind === AttackKind.Rats) return "rats";
  if (kind === AttackKind.Raid) return "raid";
  if (kind === AttackKind.Trap) return "trap";
  return "caveIn";
}

/** What the bridge's tag calls an attack: "rats", "cave-in", or a trap by its setting, "glue trap". */
function attackWord(attack: IncomingAttack): string {
  if (attack.kind === AttackKind.Trap) return (trapNames[attack.setting ?? 0] ?? "trap").toLowerCase();
  return attackNames[attack.kind].toLowerCase();
}

/** A share of the way from `from` to `to` at `serverTime`, from 0 to 1. */
const progressBetween = (from: number, to: number, serverTime: number) =>
  Math.max(0, Math.min(1, (serverTime - from) / Math.max(1, to - from)));

/**
 * The intruders in a seat's mine at `serverTime`, as the arena draws them:
 * the taps each still takes for the mine's player, less the taps of
 * this device the server has not shown yet (`chases`, mine only).
 */
export function intrudersOf(
  view: MatchView,
  seat: SeatView,
  serverTime: number,
  chases: Chases | null,
): IntruderSpot[] {
  const spots: IntruderSpot[] = [];
  const tapPower = Math.max(1, seat.tapPower);
  for (const intrusion of view.intrusions ?? []) {
    if (intrusion.to !== seat.seat || intrusion.overAt !== 0 || serverTime >= intrusion.until) continue;
    const kind = intruderKind(intrusion.kind);
    const cut = intrusion.kind === AttackKind.Trap ? view.trapSettings?.[intrusion.setting ?? 0]?.cutBP : undefined;
    const label = cut ? `−${percent(cut)}` : undefined; // a trap's cut, on its tag
    const theme = view.players?.[intrusion.from]?.skins?.attacks;
    const model = intrusion.building !== undefined ? (buildingModel[intrusion.building] ?? "prospector") : undefined;
    intrusion.health.forEach((health, index) => {
      const unseenTaps = pendingOf(chases?.get(chaseKey(intrusion.id, index)), health, tapPower);
      const taps = tapsToClear(health, tapPower) - unseenTaps;
      if (health <= 0 || taps <= 0) return;
      spots.push({
        attack: intrusion.id,
        index,
        kind,
        taps,
        maxTaps: tapsToClear(intrusion.maxHealth, tapPower),
        progress: kind === "thief" ? progressBetween(intrusion.landedAt, intrusion.until, serverTime) : 0,
        speed: kind === "thief" ? 1 / Math.max(1, intrusion.until - intrusion.landedAt) : 0,
        ...(model ? { building: model } : {}),
        ...(kind === "trap" ? { setting: intrusion.setting ?? 0 } : {}),
        ...(label ? { label } : {}),
        ...(theme ? { theme } : {}),
      });
    });
  }
  return spots;
}

/** The attacks on the bridge at `serverTime`: between the viewpoint and the opponent shown. Convoys and interceptions go between teammates' mines. */
export function onTheBridge(
  view: MatchView,
  viewpoint: SeatView,
  target: SeatView | null,
  serverTime: number,
): FlyingAttack[] {
  return (view.incoming ?? [])
    .filter((attack) => attack.kind !== AttackKind.Convoy && attack.kind !== AttackKind.Intercept)
    .filter(
      (attack) =>
        attack.arriveAt > serverTime &&
        (attack.to === viewpoint.seat || (target && attack.from === viewpoint.seat && attack.to === target.seat)),
    )
    .map((attack) => {
      const fromViewpoint = attack.from === viewpoint.seat;
      const theme = view.players?.find((seat) => seat.seat === attack.from)?.skins?.attacks;
      return {
        id: attack.id,
        kind: bridgeKind(attack.kind),
        ...(attack.kind === AttackKind.Trap ? { setting: attack.setting ?? 0 } : {}),
        ours: fromViewpoint,
        progress: progressBetween(attack.launchedAt, attack.arriveAt, serverTime),
        label: `${fromViewpoint ? "Your" : "Their"} ${attackWord(attack)} ${seconds(attack.arriveAt - serverTime)}`,
        // The sender's raiders' skin.
        ...(theme ? { theme } : {}),
      };
    });
}

/**
 * How big each hoard is drawn, from 0 to 1: the leader's is full, the other
 * one shrinks with the gap, so that a small lead still shows.
 */
export function hoardSizes(ourStock: number, theirStock: number): { ours: number; theirs: number } {
  const top = Math.max(ourStock, theirStock, 1);
  const size = (stock: number) => 1 - Math.min(0.6, (6 * (top - stock)) / top);
  return { ours: size(ourStock), theirs: size(theirStock) };
}

export interface ArenaInput {
  /** The match seen from `props.me`: my seat, or the seat a spectator watches. */
  props: ActionProps;
  /** The opponent's stock, as displayed. */
  theirStock: number;
  /** Whether the viewpoint's team leads, by team totals. */
  weLead: boolean;
  /** Mines one tap; false when above the rate limit. Null while the crystal mines nothing. */
  onTap: (() => boolean) | null;
  /** A spectator's arena: the taps on it do nothing, the heroes say no reason. */
  spectator?: boolean;
}

/** What the scene draws at `serverTime`; `chases` must be settled first (settleChases). */
export function arenaState({ props, theirStock, weLead, spectator = false }: ArenaInput, chases: Chases): ArenaState {
  const { view, me, target, serverTime, stock } = props;
  const hoards = hoardSizes(stock, theirStock);
  const troll = trollAt(view, serverTime);
  const whyNot = spectator
    ? null
    : (hero: Hero) => {
        const state = me.heroes[hero];
        return state ? activeWhy(props, hero, state) : null;
      };
  return {
    troll: troll
      ? {
          hp: troll.hp,
          maxHp: troll.maxHp,
          label: `Troll ${troll.hp}/${troll.maxHp} · ${seconds(troll.until - serverTime)}`,
        }
      : null,
    me: {
      ...sideOf(
        me,
        hoards.ours,
        weLead,
        serverTime,
        whyNot,
        intrudersOf(view, me, serverTime, spectator ? null : chases),
        view.guardTapEvery,
      ),
      gesture: gestureOf(view, me.seat, serverTime),
      saying: sayingOf(view, me.seat, serverTime, spectator ? playerName(me) : "You"),
    },
    them: target
      ? {
          ...sideOf(
            target,
            hoards.theirs,
            !weLead,
            serverTime,
            null,
            intrudersOf(view, target, serverTime, null),
            view.guardTapEvery,
          ),
          gesture: gestureOf(view, target.seat, serverTime),
          saying: sayingOf(view, target.seat, serverTime, playerName(target)),
        }
      : null,
    attacks: onTheBridge(view, me, target, serverTime),
    open: !spectator && view.status === "running" && serverTime < view.endAt,
  };
}

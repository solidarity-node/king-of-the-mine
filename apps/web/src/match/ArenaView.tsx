import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AttackKind,
  Boost,
  Building,
  Hero,
  emoteOf,
  heroActive,
  heroes,
  tapsToClear,
  trollAt,
  type IncomingAttack,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import type { ActionProps } from "./actions/rows.ts";
import type { Arena, ArenaState, FlyingAttack, HeroSpot, IntruderSpot, SideState } from "../arena/Arena.ts";
import { minerOf, type CharacterKind } from "../arena/mascots.ts";
import { activeWhy, fireActive } from "./actions/heroRows.ts";
import { attackNames, gems, percent, seconds, trapNames } from "../lib/names.ts";
import { play } from "../lib/sound.ts";
import { chaseKey, pendingOf, settleChases, tapsInHand, useChaseTaps, type Chases } from "./useChaseTaps.ts";
import { useTrollHits } from "./useTrollHits.ts";

// The arena of the match screen: the 3D scene (arena/Arena.ts), loaded only
// when a match opens, with the HTML on top of it (the bar, the lead, the
// tags of the heroes and attacks). This file turns the match, as the server
// computed it, into what the scene draws, and the taps on the scene into
// moves. On a device without 3D, `fallback` shows instead of the scene.

const heroKind: Record<Hero, CharacterKind> = {
  [Hero.Foreman]: "foreman",
  [Hero.Engineer]: "engineer",
  [Hero.RatTamer]: "ratTamer",
  [Hero.Pilferer]: "pilferer",
  [Hero.Sentinel]: "sentinel",
  [Hero.FerretBreeder]: "ferretBreeder",
};

const running = (seat: SeatView, h: Hero, t: number) => (seat.heroes[h]?.until ?? 0) > t;

/** One side of the arena: the miner, the hoard, the buildings, the heroes and what acts on them. */
function side(
  seat: SeatView,
  hoard: number,
  leads: boolean,
  t: number,
  why: ((hero: Hero) => string | null) | null,
  intruders: IntruderSpot[],
): SideState {
  const spots: HeroSpot[] = heroes
    .filter((hero) => (seat.heroes[hero]?.level ?? 0) > 0)
    .map((hero) => {
      const hired = seat.heroes[hero]!;
      const armed = hero === Hero.Pilferer && seat.wallwalk;
      const blocked = why?.(hero) ?? null;
      let state: HeroSpot["state"] = "ready";
      let share = 1;
      let detail = "Ready";
      if (hired.until > t || armed) {
        state = "on";
        share = armed ? 1 : (hired.until - t) / Math.max(1, hired.duration);
        detail = armed ? "Armed" : seconds(hired.until - t);
      } else if (hired.readyAt > t) {
        state = "wait";
        share = 1 - (hired.readyAt - t) / Math.max(1, hired.cooldown);
        detail = seconds(hired.readyAt - t);
      } else if (blocked) {
        state = "wait";
        detail = blocked;
      }
      return { hero, kind: heroKind[hero], state, share, label: heroActive[hero], detail };
    });
  return {
    miner: minerOf(seat.race),
    hoard,
    buildings: {
      prospector: seat.buildings[Building.Prospector] ?? 0,
      // The Deep Drill stands as a shaft until it has its own model.
      shaft: (seat.buildings[Building.MineShaft] ?? 0) + (seat.buildings[Building.DeepDrill] ?? 0),
      forge: seat.buildings[Building.CrystalForge] ?? 0,
      box: seat.buildings[Building.Strongbox] ?? 0,
      guard: seat.buildings[Building.GuardPost] ?? 0,
    },
    heroes: spots,
    guarding: (seat.buildings[Building.GuardPost] ?? 0) > 0 && intruders.length > 0,
    // Overdrive glows as the Foreman's Overtime, the Crystal Shield as the Sentinel's window.
    overtime: running(seat, Hero.Foreman, t) || (seat.boosts?.[Boost.Overdrive]?.until ?? 0) > t,
    automaton: running(seat, Hero.Engineer, t),
    shielded: running(seat, Hero.Sentinel, t) || (seat.boosts?.[Boost.CrystalShield]?.until ?? 0) > t,
    intruders,
    leads,
    ...(seat.skins ? { skins: seat.skins } : {}),
    ...(seat.decorations ? { decorations: seat.decorations } : {}),
  };
}

/** The gesture a seat's mascot plays at t: an emote of the shop said in the last 2.5 seconds. */
function gestureOf(view: MatchView, seat: number, t: number): string | null {
  const said = (view.emotes ?? []).filter((emote) => emote.seat === seat && t - emote.at < 2.5).at(-1);
  return (said && emoteOf(said.emote)?.gesture) || null;
}

const buildingName: Record<number, "prospector" | "shaft" | "forge"> = {
  [Building.Prospector]: "prospector",
  [Building.MineShaft]: "shaft",
  [Building.CrystalForge]: "forge",
};

/** How the arena draws an intruder: rats, a thief, a trap, or the rocks of a cave-in. */
function intruderKind(kind: AttackKind): IntruderSpot["kind"] {
  if (kind === AttackKind.Rats) return "rat";
  if (kind === AttackKind.Raid) return "thief";
  if (kind === AttackKind.Trap) return "trap";
  return "rock";
}

/** How the bridge draws an attack on its way. */
function bridgeKind(kind: AttackKind): FlyingAttack["kind"] {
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

/**
 * The intruders in seat `seat`'s mine at t, as the arena draws them:
 * the taps each still takes for the mine's player, less the taps of this
 * device the server has not shown yet.
 */
function intrudersOf(view: MatchView, seat: SeatView, t: number, chases: Chases | null): IntruderSpot[] {
  const out: IntruderSpot[] = [];
  const power = Math.max(1, seat.tapPower);
  for (const intrusion of view.intrusions ?? []) {
    if (intrusion.to !== seat.seat || intrusion.overAt !== 0 || t >= intrusion.until) continue;
    const kind = intruderKind(intrusion.kind);
    const cut = intrusion.kind === AttackKind.Trap ? view.trapSettings?.[intrusion.setting ?? 0]?.cutBP : undefined;
    const label = cut ? `−${percent(cut)}` : undefined; // a trap's cut, on its tag
    const span = Math.max(1, intrusion.until - intrusion.landedAt);
    const theme = view.players?.[intrusion.from]?.skins?.attacks;
    intrusion.health.forEach((health, i) => {
      const taps = tapsToClear(health, power) - pendingOf(chases?.get(chaseKey(intrusion.id, i)), health, power);
      if (health <= 0 || taps <= 0) return;
      out.push({
        attack: intrusion.id,
        index: i,
        kind,
        taps,
        maxTaps: tapsToClear(intrusion.maxHealth, power),
        progress: kind === "thief" ? Math.max(0, Math.min(1, (t - intrusion.landedAt) / span)) : 0,
        speed: kind === "thief" ? 1 / span : 0,
        ...(intrusion.building !== undefined ? { building: buildingName[intrusion.building] ?? "prospector" } : {}),
        ...(kind === "trap" ? { setting: intrusion.setting ?? 0 } : {}),
        ...(label ? { label } : {}),
        ...(theme ? { theme } : {}),
      });
    });
  }
  return out;
}

/** The attacks on the bridge at t: between me and the opponent shown. Convoys and interceptions go between teammates' mines. */
function onTheBridge(view: MatchView, me: SeatView, target: SeatView | null, t: number): FlyingAttack[] {
  return (view.incoming ?? [])
    .filter((attack) => attack.kind !== AttackKind.Convoy && attack.kind !== AttackKind.Intercept)
    .filter(
      (attack) =>
        attack.arriveAt > t &&
        (attack.to === me.seat || (target && attack.from === me.seat && attack.to === target.seat)),
    )
    .map((attack) => ({
      id: attack.id,
      kind: bridgeKind(attack.kind),
      ...(attack.kind === AttackKind.Trap ? { setting: attack.setting ?? 0 } : {}),
      mine: attack.from === me.seat,
      progress: Math.max(0, Math.min(1, (t - attack.launchedAt) / Math.max(1, attack.arriveAt - attack.launchedAt))),
      label: `${attack.from === me.seat ? "Your" : "Their"} ${attackWord(attack)} ${seconds(attack.arriveAt - t)}`,
      // The sender's raiders' skin.
      theme: view.players?.find((seat) => seat.seat === attack.from)?.skins?.attacks,
    }));
}

export interface ArenaInput {
  props: ActionProps;
  /** The opponent's stock, as displayed. */
  theirStock: number;
  /** Whether my team leads, by team totals. */
  weLead: boolean;
  /** Mines one tap; false when above the rate limit. Null while the crystal mines nothing. */
  onTap: (() => boolean) | null;
}

/** What the scene draws at t; `chases` must be settled first (settleChases). */
function arenaState({ props, theirStock, weLead }: ArenaInput, chases: Chases): ArenaState {
  const { view, me, target, t, stock } = props;
  // The hoards: the leader's is full, the other one shrinks with the gap, so a small lead still shows.
  const top = Math.max(stock, theirStock, 1);
  const hoard = (x: number) => 1 - Math.min(0.6, (6 * (top - x)) / top);
  const troll = trollAt(view, t);
  const why = (hero: Hero) => activeWhy(props, hero, me.heroes[hero]!);
  return {
    troll: troll
      ? { hp: troll.hp, maxHp: troll.maxHp, label: `Troll ${troll.hp}/${troll.maxHp} · ${seconds(troll.until - t)}` }
      : null,
    me: {
      ...side(me, hoard(stock), weLead, t, why, intrudersOf(view, me, t, chases)),
      gesture: gestureOf(view, me.seat, t),
    },
    them: target
      ? {
          ...side(target, hoard(theirStock), !weLead, t, null, intrudersOf(view, target, t, null)),
          gesture: gestureOf(view, target.seat, t),
        }
      : null,
    attacks: onTheBridge(view, me, target, t),
    open: view.status === "running" && t < view.endAt,
  };
}

/** Hands the scene the match as it stands, once the taps a read now shows are forgotten. */
function redraw(arena: Arena | null, input: ArenaInput, chases: Chases) {
  if (!arena) return;
  settleChases(chases, input.props.view, input.props.me.tapPower);
  arena.update(arenaState(input, chases));
}

export function ArenaView(input: ArenaInput & { children: ReactNode; fallback: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const arena = useRef<Arena | null>(null);
  const latest = useRef(input);
  latest.current = input;
  const [mode, setMode] = useState<"loading" | "scene" | "flat">("loading");
  const hitTroll = useTrollHits(input.props.session, input.props.view.id);
  // Taps on intruders, by intruder: the arena shows them at once, before the server does.
  const chases = useChaseTaps(input.props.session, input.props.view);

  useEffect(() => {
    let alive = true;
    import("../arena/Arena.ts")
      .then(({ Arena, canDraw3D }) => {
        if (!alive || !host.current || !tags.current) return;
        if (!canDraw3D()) return setMode("flat");
        arena.current = new Arena(host.current, tags.current, {
          onMine: () => {
            const { onTap, props } = latest.current;
            if (props.me.allowed?.tap === false) return "No tapping here";
            if (!onTap?.()) return null;
            return `+${gems(props.me.clickGain, 1)}`;
          },
          onTroll: () => {
            const { props } = latest.current;
            if (!trollAt(props.view, props.t)) return "Gone";
            hitTroll();
            play("hit");
            return "Hit!";
          },
          onChase: (attack: number, index: number) => {
            const { props } = latest.current;
            const intrusion = props.view.intrusions?.find((candidate) => candidate.id === attack);
            if (!intrusion || props.view.status !== "running") return { text: "", counted: false };
            if (props.me.allowed?.chase === false) return { text: "Guards only", counted: false };
            const key = chaseKey(attack, index);
            const power = Math.max(1, props.me.tapPower);
            const health = intrusion.health[index] ?? 0;
            settleChases(chases, props.view, power);
            const left = tapsToClear(health, power) - pendingOf(chases.get(key), health, power);
            if (left <= 0) return { text: "", counted: false };
            if (tapsInHand(props.view, props.me, props.t, chases) < 1) return { text: "No taps left", counted: false };
            const chase = chases.get(key) ?? { unsent: 0, sent: 0, base: health, since: 0 };
            chase.unsent++;
            chases.set(key, chase);
            redraw(arena.current, latest.current, chases);
            play(left === 1 ? "chased" : "hit");
            return { text: left === 1 ? "Chased!" : "", counted: true };
          },
          onHero: (hero: Hero) => {
            const { props } = latest.current;
            const hired = props.me.heroes[hero];
            if (!hired) return "";
            const why = activeWhy(props, hero, hired);
            if (why) return why;
            props.act(() => fireActive(props, hero));
            play("hero");
            return `${heroActive[hero]}!`;
          },
        });
        redraw(arena.current, latest.current, chases);
        setMode("scene");
      })
      .catch(() => alive && setMode("flat"));
    return () => {
      alive = false;
      arena.current?.dispose();
      arena.current = null;
    };
  }, [hitTroll, chases]);

  // Every render (10 times a second) hands the scene the current match.
  useEffect(() => {
    redraw(arena.current, input, chases);
  });

  return (
    <div className={`arena is-${mode}`} ref={host}>
      {mode === "flat" && <div className="arena-flat">{input.fallback}</div>}
      {mode === "loading" && <p className="arena-loading">Opening the mine…</p>}
      <div className="arena-tags" ref={tags} />
      <div className="arena-overlay">{input.children}</div>
    </div>
  );
}

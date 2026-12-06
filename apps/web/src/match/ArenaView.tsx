import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  AttackKind,
  Boost,
  Building,
  Hero,
  Race,
  emoteOf,
  heroActive,
  heroes,
  type MatchView,
  type SeatView,
} from "@kingofthemine/core";
import type { ActionProps } from "./actions/rows.ts";
import type { Arena, ArenaState, FlyingAttack, HeroSpot, IntruderSpot, SideState } from "../arena/Arena.ts";
import type { CharacterKind } from "../arena/models.ts";
import { activeWhy, fireActive } from "./HeroTiles.tsx";
import { gems, percent, seconds, trapNames } from "../lib/names.ts";
import { play } from "../lib/sound.ts";

// The arena of the match screen: the 3D scene (arena/Arena.ts), loaded only
// when a match opens, with the HTML on top of it (the bar, the lead, the
// tags of the heroes and attacks). This file turns the match, as the server
// computed it, into what the scene draws, and the taps on the scene into
// moves. On a device without 3D, `fallback` shows instead of the scene.

const minerOf: Record<Race, CharacterKind> = {
  [Race.Gnome]: "grower",
  [Race.Goblin]: "slime",
  [Race.Dwarf]: "golem",
  [Race.Sprite]: "wisps",
};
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
    miner: minerOf[seat.race as Race] ?? "grower",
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

const attackWord: Record<AttackKind, string> = {
  [AttackKind.Rats]: "rats",
  [AttackKind.Raid]: "raid",
  [AttackKind.CaveIn]: "cave-in",
  [AttackKind.Intercept]: "interception",
  [AttackKind.Convoy]: "convoy",
  [AttackKind.Trap]: "trap",
  [AttackKind.Quake]: "quake",
};

const buildingName: Record<number, "prospector" | "shaft" | "forge"> = {
  [Building.Prospector]: "prospector",
  [Building.MineShaft]: "shaft",
  [Building.CrystalForge]: "forge",
};

/** Taps on one intruder that the last read of the match does not show yet. */
interface ChaseTaps {
  /** Tapped, not sent yet. */
  unsent: number;
  /** Sent since the read that showed `base` health, not all counted in a read yet. */
  sent: number;
  base: number;
  since: number;
}

/** Of the taps on an intruder whose health reads `health`, those the read does not show yet. */
function pendingOf(c: ChaseTaps | undefined, health: number, power: number): number {
  if (!c) return 0;
  const counted = c.sent > 0 ? Math.max(0, Math.round((c.base - health) / Math.max(1, power))) : 0;
  // Every tap sent is in the read, or the server did not count some (no taps left): the read is right.
  if (c.sent > 0 && (counted >= c.sent || Date.now() - c.since > 3_000)) c.sent = 0;
  return c.unsent + (c.sent > 0 ? c.sent - counted : 0);
}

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

/**
 * The intruders in seat `seat`'s mine at t, as the arena draws them:
 * the taps each still takes for the mine's player, less the taps of this
 * device the server has not shown yet.
 */
function intrudersOf(
  view: MatchView,
  seat: SeatView,
  t: number,
  chases: Map<string, ChaseTaps> | null,
): IntruderSpot[] {
  const out: IntruderSpot[] = [];
  const power = Math.max(1, seat.tapPower);
  for (const intrusion of view.intrusions ?? []) {
    if (intrusion.to !== seat.seat || intrusion.overAt !== 0 || t >= intrusion.until) continue;
    const kind = intruderKind(intrusion.kind);
    const cut = intrusion.kind === AttackKind.Trap ? view.trapSettings?.[intrusion.setting ?? 0]?.cutBP : undefined;
    const span = Math.max(1, intrusion.until - intrusion.landedAt);
    const theme = view.players?.[intrusion.from]?.skins?.attacks;
    intrusion.health.forEach((health, i) => {
      const taps = Math.ceil(health / power) - pendingOf(chases?.get(`${intrusion.id}/${i}`), health, power);
      if (health <= 0 || taps <= 0) return;
      out.push({
        attack: intrusion.id,
        index: i,
        kind,
        taps,
        maxTaps: Math.ceil(intrusion.maxHealth / power),
        progress: kind === "thief" ? Math.max(0, Math.min(1, (t - intrusion.landedAt) / span)) : 0,
        speed: kind === "thief" ? 1 / span : 0,
        ...(intrusion.building !== undefined ? { building: buildingName[intrusion.building] ?? "prospector" } : {}),
        ...(kind === "trap" ? { setting: intrusion.setting ?? 0, ...(cut ? { label: `−${percent(cut)}` } : {}) } : {}),
        ...(theme ? { theme } : {}),
      });
    });
  }
  return out;
}

/** Taps the player has in hand at t: the mining bank holds 6 a second, up to a minute; chases not read yet are spent. */
function tapsInHand(view: MatchView, me: SeatView, t: number, chases: Map<string, ChaseTaps>): number {
  const bank = me.minedAt < view.startAt ? (t - view.startAt) * 1000 : me.mineBank + (t - me.minedAt) * 1000;
  let spent = 0;
  for (const chase of chases.values()) spent += chase.unsent + chase.sent;
  return (Math.min(view.mineWindow * 1000, bank) / 1000) * view.maxClicksPerSecond - spent;
}

/** The troll standing in the tunnel at t, if any. */
export const trollUp = (view: MatchView, t: number) =>
  view.trolls?.find((troll) => !troll.over && troll.hp > 0 && troll.at <= t && t < troll.until) ?? null;

export interface ArenaInput {
  props: ActionProps;
  /** The opponent's stock, as displayed. */
  theirStock: number;
  /** Whether my team leads, by team totals. */
  weLead: boolean;
  /** Mines one tap; false when above the rate limit. */
  mine: (() => boolean) | null;
}

function arenaState({ props, theirStock, weLead }: ArenaInput, chases: Map<string, ChaseTaps>): ArenaState {
  const { view, me, target, t, stock } = props;
  // The hoards: the leader's is full, the other one shrinks with the gap, so a small lead still shows.
  const top = Math.max(stock, theirStock, 1);
  const hoard = (x: number) => 1 - Math.min(0.6, (6 * (top - x)) / top);
  const attacks = (view.incoming ?? [])
    // The bridge carries the attacks between me and the opponent shown; convoys and interceptions go between teammates' mines.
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
      label: `${attack.from === me.seat ? "Your" : "Their"} ${attack.kind === AttackKind.Trap ? (trapNames[attack.setting ?? 0] ?? "trap").toLowerCase() : attackWord[attack.kind]} ${seconds(attack.arriveAt - t)}`,
      // The sender's raiders' skin.
      theme: view.players?.find((seat) => seat.seat === attack.from)?.skins?.attacks,
    }));
  const tr = trollUp(view, t);
  return {
    troll: tr ? { hp: tr.hp, maxHp: tr.maxHp, label: `Troll ${tr.hp}/${tr.maxHp} · ${seconds(tr.until - t)}` } : null,
    me: {
      ...side(
        me,
        hoard(stock),
        weLead,
        t,
        (hero) => activeWhy(props, hero, me.heroes[hero]!),
        intrudersOf(view, me, t, chases),
      ),
      gesture: gestureOf(view, me.seat, t),
    },
    them: target
      ? {
          ...side(target, hoard(theirStock), !weLead, t, null, intrudersOf(view, target, t, null)),
          gesture: gestureOf(view, target.seat, t),
        }
      : null,
    attacks,
    open: view.status === "running" && t < view.endAt,
  };
}

export function ArenaView(input: ArenaInput & { children: ReactNode; fallback: ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const tags = useRef<HTMLDivElement>(null);
  const arena = useRef<Arena | null>(null);
  const latest = useRef(input);
  latest.current = input;
  const [mode, setMode] = useState<"loading" | "scene" | "flat">("loading");
  // Taps on the troll go to the server together, a few times a second.
  const trollHits = useRef(0);
  useEffect(() => {
    const timer = setInterval(() => {
      const hits = trollHits.current;
      if (hits === 0) return;
      trollHits.current = 0;
      const { props } = latest.current;
      props.session.client.hitTroll(props.view.id, hits).catch(() => undefined);
    }, 700);
    return () => clearInterval(timer);
  }, []);
  // Taps on intruders too, by intruder; the arena shows them at once, before the server does.
  const chases = useRef(new Map<string, ChaseTaps>());
  useEffect(() => {
    const timer = setInterval(() => {
      const { props } = latest.current;
      const hits: Array<{ attack: number; intruder: number; hits: number }> = [];
      for (const [key, chase] of chases.current) {
        if (chase.unsent === 0) continue;
        const [attack, intruder] = key.split("/").map(Number) as [number, number];
        if (chase.sent === 0) {
          chase.base = props.view.intrusions?.find((intrusion) => intrusion.id === attack)?.health[intruder] ?? 0;
          chase.since = Date.now();
        }
        hits.push({ attack, intruder, hits: chase.unsent });
        chase.sent += chase.unsent;
        chase.unsent = 0;
        if (hits.length === 16) break;
      }
      if (hits.length === 0) return;
      props.session.client.chase(props.view.id, hits).catch(() => {
        for (const hit of hits) chases.current.delete(`${hit.attack}/${hit.intruder}`);
      });
    }, 300);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let alive = true;
    import("../arena/Arena.ts")
      .then(({ Arena, canDraw3D }) => {
        if (!alive || !host.current || !tags.current) return;
        if (!canDraw3D()) return setMode("flat");
        arena.current = new Arena(host.current, tags.current, {
          onMine: () => {
            const { mine, props } = latest.current;
            if (props.me.allowed?.tap === false) return "No tapping here";
            if (!mine?.()) return null;
            return `+${gems(props.me.clickGain, 1)}`;
          },
          onTroll: () => {
            const { props } = latest.current;
            if (!trollUp(props.view, props.t)) return "Gone";
            trollHits.current++;
            play("hit");
            return "Hit!";
          },
          onChase: (attack: number, index: number) => {
            const { props } = latest.current;
            const intrusion = props.view.intrusions?.find((candidate) => candidate.id === attack);
            if (!intrusion || props.view.status !== "running") return { text: "", counted: false };
            if (props.me.allowed?.chase === false) return { text: "Guards only", counted: false };
            const key = `${attack}/${index}`;
            const power = Math.max(1, props.me.tapPower);
            const health = intrusion.health[index] ?? 0;
            const left = Math.ceil(health / power) - pendingOf(chases.current.get(key), health, power);
            if (left <= 0) return { text: "", counted: false };
            if (tapsInHand(props.view, props.me, props.t, chases.current) < 1)
              return { text: "No taps left", counted: false };
            const chase = chases.current.get(key) ?? { unsent: 0, sent: 0, base: health, since: 0 };
            chase.unsent++;
            chases.current.set(key, chase);
            arena.current?.update(arenaState(latest.current, chases.current));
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
        arena.current.update(arenaState(latest.current, chases.current));
        setMode("scene");
      })
      .catch(() => alive && setMode("flat"));
    return () => {
      alive = false;
      arena.current?.dispose();
      arena.current = null;
    };
  }, []);

  // Every render (10 times a second) hands the scene the current match.
  useEffect(() => {
    arena.current?.update(arenaState(input, chases.current));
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

/** The big countdown before the start, and "Time's up!" at the end, over the arena. */
export function ArenaMoment({ view, t }: { view: MatchView; t: number }) {
  const startsIn = view.startAt - t;
  if (view.status === "starting" || (view.status === "running" && startsIn > -1)) {
    const secondsToGo = Math.ceil(startsIn);
    return (
      <div className="arena-moment" role="timer" aria-live="assertive">
        <span key={secondsToGo > 0 ? secondsToGo : "go"} className={`countdown-number ${secondsToGo > 0 ? "" : "go"}`}>
          {secondsToGo > 0 ? secondsToGo : "Go!"}
        </span>
      </div>
    );
  }
  if (view.status === "ended") {
    return (
      <div className="arena-moment">
        <div className="times-up">{view.forfeitTeam >= 0 ? "Game over!" : "Time's up!"}</div>
      </div>
    );
  }
  return null;
}

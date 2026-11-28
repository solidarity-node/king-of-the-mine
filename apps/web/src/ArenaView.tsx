import { useEffect, useRef, useState, type ReactNode } from "react";
import { AttackKind, Building, Hero, Race, heroActive, heroes, type MatchView, type SeatView } from "@clickerwars/core";
import type { ActionProps } from "./ActionTiles.tsx";
import type { Arena, ArenaState, HeroSpot, SideState } from "./arena/Arena.ts";
import type { CharacterKind } from "./arena/models.ts";
import { activeWhy, fireActive } from "./HeroTiles.tsx";
import { gems, seconds } from "./names.ts";

// The arena of the match screen: the 3D scene (arena/Arena.ts), loaded only
// when a match opens, with the HTML on top of it (the bar, the lead, the
// tags of the heroes and attacks). This file turns the match, as the realm
// computed it, into what the scene draws, and the taps on the scene into
// moves. On a device without 3D, `fallback` shows instead of the scene.

const minerOf: Record<Race, CharacterKind> = {
  [Race.Gnome]: "gnome",
  [Race.Goblin]: "goblin",
  [Race.Dwarf]: "dwarf",
  [Race.Sprite]: "sprite",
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
function side(seat: SeatView, hoard: number, leads: boolean, t: number, why: ((h: Hero) => string | null) | null): SideState {
  const spots: HeroSpot[] = heroes
    .filter((h) => (seat.heroes[h]?.level ?? 0) > 0)
    .map((h) => {
      const v = seat.heroes[h]!;
      const armed = h === Hero.Pilferer && seat.wallwalk;
      const blocked = why?.(h) ?? null;
      let state: HeroSpot["state"] = "ready";
      let share = 1;
      let detail = "Ready";
      if (v.until > t || armed) {
        state = "on";
        share = armed ? 1 : (v.until - t) / Math.max(1, v.duration);
        detail = armed ? "Armed" : seconds(v.until - t);
      } else if (v.readyAt > t) {
        state = "wait";
        share = 1 - (v.readyAt - t) / Math.max(1, v.cooldown);
        detail = seconds(v.readyAt - t);
      } else if (blocked) {
        state = "wait";
        detail = blocked;
      }
      return { hero: h, kind: heroKind[h], state, share, label: heroActive[h], detail };
    });
  return {
    miner: minerOf[seat.race as Race] ?? "gnome",
    hoard,
    buildings: {
      prospector: seat.buildings[Building.Prospector] ?? 0,
      shaft: seat.buildings[Building.MineShaft] ?? 0,
      forge: seat.buildings[Building.CrystalForge] ?? 0,
      box: seat.buildings[Building.Strongbox] ?? 0,
    },
    heroes: spots,
    overtime: running(seat, Hero.Foreman, t),
    automaton: running(seat, Hero.Engineer, t),
    shielded: running(seat, Hero.Sentinel, t),
    hidden: t < seat.hideUntil,
    ratsIn: seat.effects.some((e) => e.delta < 0 && e.start <= t && t < e.end),
    ferret: seat.ferrets > 0,
    leads,
  };
}

export interface ArenaInput {
  props: ActionProps;
  /** The opponent's stock, as displayed. */
  theirStock: number;
  /** Whether my team leads, by team totals. */
  weLead: boolean;
  /** Mines one tap; false when above the rate limit. */
  mine: (() => boolean) | null;
}

function arenaState({ props, theirStock, weLead }: ArenaInput): ArenaState {
  const { view, me, target, t, stock } = props;
  // The hoards: the leader's is full, the other one shrinks with the gap, so a small lead still shows.
  const top = Math.max(stock, theirStock, 1);
  const hoard = (x: number) => 1 - Math.min(0.6, (6 * (top - x)) / top);
  const attacks = (view.incoming ?? [])
    .filter((a) => a.arriveAt > t && (a.to === me.seat || (target && a.from === me.seat && a.to === target.seat)))
    .map((a) => ({
      id: a.id,
      rats: a.kind === AttackKind.Rats,
      mine: a.from === me.seat,
      progress: Math.max(0, Math.min(1, (t - a.launchedAt) / Math.max(1, a.arriveAt - a.launchedAt))),
      label: `${a.from === me.seat ? "Your" : "Their"} ${a.kind === AttackKind.Rats ? "rats" : "raid"} ${seconds(a.arriveAt - t)}`,
    }));
  return {
    me: side(me, hoard(stock), weLead, t, (h) => activeWhy(props, h, me.heroes[h]!)),
    them: target ? side(target, hoard(theirStock), !weLead, t, null) : null,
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

  useEffect(() => {
    let alive = true;
    import("./arena/Arena.ts")
      .then(({ Arena, canDraw3D }) => {
        if (!alive || !host.current || !tags.current) return;
        if (!canDraw3D()) return setMode("flat");
        arena.current = new Arena(host.current, tags.current, {
          onMine: () => {
            const { mine, props } = latest.current;
            if (!mine || !mine()) return null;
            return `+${gems(props.me.clickGain, 1)}`;
          },
          onHero: (h: Hero) => {
            const { props } = latest.current;
            const v = props.me.heroes[h];
            if (!v) return "";
            const why = activeWhy(props, h, v);
            if (why) return why;
            props.act(() => fireActive(props, h));
            return `${heroActive[h]}!`;
          },
        });
        arena.current.update(arenaState(latest.current));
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
    arena.current?.update(arenaState(input));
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
    const n = Math.ceil(startsIn);
    return (
      <div className="arena-moment" role="timer" aria-live="assertive">
        <span key={n > 0 ? n : "go"} className={`countdown-number ${n > 0 ? "" : "go"}`}>
          {n > 0 ? n : "Go!"}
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

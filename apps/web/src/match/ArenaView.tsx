import { useEffect, useRef, useState, type ReactNode } from "react";
import { heroActive, tapsToClear, trollAt, type Hero } from "@kingofthemine/core";
import type { Arena } from "../arena/Arena.ts";
import { gems } from "../lib/names.ts";
import { play } from "../lib/sound.ts";
import { activeWhy, fireActive } from "./actions/heroRows.ts";
import { arenaState, type ArenaInput } from "./arenaMapping.ts";
import { chaseKey, pendingOf, settleChases, tapsInHand, useChaseTaps, type Chases } from "./useChaseTaps.ts";
import { useTrollHits } from "./useTrollHits.ts";

// The arena of the match screen: the 3D scene (arena/Arena.ts), loaded only
// when a match opens, with the HTML on top of it (the bar, the lead, the
// tags of the heroes and attacks). The match becomes what the scene draws in
// arenaMapping.ts; this file hands it to the scene and turns the taps on the
// scene into moves. A spectator's taps do nothing. On a device without 3D,
// `fallback` shows instead of the scene.

export type { ArenaInput } from "./arenaMapping.ts";

/** Hands the scene the match as it stands, once the taps a read now shows are forgotten. */
function redraw(arena: Arena | null, input: ArenaInput, chases: Chases) {
  if (!arena) return;
  settleChases(chases, input.props.view, input.props.me.tapPower);
  arena.update(arenaState(input, chases));
}

export function ArenaView(
  input: ArenaInput & {
    children: ReactNode;
    fallback: ReactNode;
    /** The top of the dock's open sheet, in pixels from the top of the window: the scene slides up above it. Null with no sheet open. */
    sheetTop: number | null;
  },
) {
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
            const { onTap, props, spectator } = latest.current;
            if (spectator) return null;
            if (props.me.allowed?.tap === false) return "No tapping here";
            if (!onTap?.()) return null;
            return `+${gems(props.me.tapGain, 1)}`;
          },
          onTroll: () => {
            const { props, spectator } = latest.current;
            if (spectator) return "";
            if (!trollAt(props.view, props.serverTime)) return "Gone";
            hitTroll();
            play("hit");
            return "Hit!";
          },
          onChase: (attack: number, index: number) => {
            const { props, spectator } = latest.current;
            const intrusion = props.view.intrusions?.find((candidate) => candidate.id === attack);
            if (spectator || !intrusion || props.view.status !== "running") return { text: "", counted: false };
            if (props.me.allowed?.chase === false) return { text: "Guards only", counted: false };
            const key = chaseKey(attack, index);
            const tapPower = Math.max(1, props.me.tapPower);
            const health = intrusion.health[index] ?? 0;
            settleChases(chases, props.view, tapPower);
            const left = tapsToClear(health, tapPower) - pendingOf(chases.get(key), health, tapPower);
            if (left <= 0) return { text: "", counted: false };
            if (tapsInHand(props.me, chases) < 1) return { text: "No taps left", counted: false };
            const chase = chases.get(key) ?? { unsent: 0, sent: 0, base: health, since: 0 };
            chase.unsent++;
            chases.set(key, chase);
            redraw(arena.current, latest.current, chases);
            play(left === 1 ? "chased" : "hit");
            return { text: left === 1 ? "Chased!" : "", counted: true };
          },
          onHero: (hero: Hero) => {
            const { props, spectator } = latest.current;
            const hired = props.me.heroes[hero];
            if (spectator || !hired) return "";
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

  // Every render (10 times a second) hands the scene the current match, and how much of it the open sheet covers.
  useEffect(() => {
    redraw(arena.current, input, chases);
    const bottom = host.current?.getBoundingClientRect().bottom ?? 0;
    const cover = input.sheetTop === null ? 0 : Math.max(0, bottom - input.sheetTop);
    arena.current?.setCover(cover);
    // What sits at the bottom of the arena (the 💬 button) climbs above the sheet.
    host.current?.style.setProperty("--cover", `${cover}px`);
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

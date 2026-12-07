import { useRef } from "react";
import { artDataUrl, heroActive, heroArt, heroName } from "@kingofthemine/core";
import { activeText, activeWhy, fireActive, hiredHeroes } from "./actions/heroRows.ts";
import type { ActionProps } from "./actions/rows.ts";

// The heroes' quick buttons under the crystal, on a device without
// 3D: the arena draws the heroes themselves otherwise.

/** A hero's quick button: its active running, waiting for a reason, or ready to fire. */
function quickState(running: boolean, why: string | null): "running" | "waiting" | "ready" {
  if (running) return "running";
  return why ? "waiting" : "ready";
}

/** Your hired heroes as round buttons under the crystal: tap one to fire its active. */
export function HeroQuick(props: ActionProps) {
  const { view, me, serverTime, act } = props;
  const refs = useRef<Record<number, HTMLButtonElement | null>>({});
  const hired = hiredHeroes(me);
  if (hired.length === 0) return null;
  return (
    <div className="hero-quick">
      {hired.map(({ hero, state }) => {
        const why = activeWhy(props, hero, state);
        const running = state.until > serverTime;
        const waitLeft = Math.max(0, state.readyAt - serverTime);
        const share = state.cooldown > 0 ? 1 - Math.min(1, waitLeft / state.cooldown) : 1;
        return (
          <button
            type="button"
            key={hero}
            ref={(button) => {
              refs.current[hero] = button;
            }}
            className={`hero-quick-btn ${quickState(running, why)}`}
            style={{ ["--share" as string]: `${Math.round(share * 100)}%` }}
            aria-disabled={why !== null}
            title={`${heroName[hero]}, level ${state.level}: ${heroActive[hero]}, ${activeText(hero, state, view.overtimeBP)}`}
            onClick={() => {
              const button = refs.current[hero];
              if (why) {
                if (button) {
                  button.classList.remove("shake");
                  void button.offsetWidth;
                  button.classList.add("shake");
                }
                return;
              }
              act(() => fireActive(props, hero));
            }}
          >
            <span className="hero-quick-ring">
              <img src={artDataUrl(heroArt[hero])} alt="" />
              <span className="lv">{state.level}</span>
            </span>
            <span className="hero-quick-label">{heroActive[hero]}</span>
            <small>{why ?? "Ready"}</small>
          </button>
        );
      })}
    </div>
  );
}

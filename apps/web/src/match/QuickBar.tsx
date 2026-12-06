import { Boost, Hero, type ArtName, type SeatView } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { gems, seconds } from "../lib/names.ts";
import type { ActionProps } from "./actions/rows.ts";

/** A boost as the seat shows it: its price, its recharge, and until when it works. */
type BoostState = SeatView["boosts"][number];

const boostButtons: Array<{ boost: Boost; name: string; art: ArtName; what: (lasts: number) => string }> = [
  {
    boost: Boost.GemFever,
    name: "Gem Fever",
    art: "gem",
    what: (lasts) => `Your taps mine twice as much for ${lasts} s`,
  },
  {
    boost: Boost.Overdrive,
    name: "Overdrive",
    art: "crystal-forge",
    what: (lasts) => `Your buildings mine twice as much for ${lasts} s`,
  },
  {
    boost: Boost.CrystalShield,
    name: "Crystal Shield",
    art: "hide",
    what: (lasts) => `Attacks that land in the next ${lasts} s bounce off`,
  },
];

/** Why a boost cannot be fired now, or null when it can. */
function boostWhy(
  boost: Boost,
  state: BoostState,
  { running, me, t, stock }: { running: boolean; me: SeatView; t: number; stock: number },
): string | null {
  if (!running) return "Not now";
  if (state.until > t) return "Working";
  if (state.readyAt > t) return `Ready in ${seconds(state.readyAt - t)}`;
  if (boost === Boost.Overdrive) {
    // Overdrive does not add up with the Foreman's Overtime: one doubles the buildings at a time.
    if ((me.heroes[Hero.Foreman]?.until ?? 0) > t) return "Overtime on";
    if ((me.boostGain[Boost.Overdrive] ?? 0) === 0) return "Build first";
  }
  if (stock < state.cost) return `Need ${gems(state.cost - stock)}`;
  return null;
}

/** The look of a boost's button: glowing while it works, greyed when it cannot be fired. */
function quickTone(on: boolean, why: string | null): string {
  if (on) return "on";
  return why ? "off" : "ready";
}

/**
 * The workshop's boosts, one tap away above the dock in matches of 5
 * minutes and more: each shows its price, a ring while it recharges, and
 * glows while it works.
 */
export function QuickBar({ view, me, t, stock, session, act }: ActionProps) {
  const running = view.status === "running";
  return (
    <div className="quick-bar" role="group" aria-label="Boosts">
      {boostButtons.map((button) => {
        const state = me.boosts[button.boost];
        if (!state) return null;
        const on = state.until > t;
        const left = state.readyAt > t ? state.readyAt - t : 0;
        const why = boostWhy(button.boost, state, { running, me, t, stock });
        return (
          <button
            type="button"
            key={button.boost}
            className={`quick ${quickTone(on, why)}`}
            aria-disabled={why !== null}
            title={`${button.name}: ${button.what(state.lasts)}${why ? ` (${why})` : ""}`}
            aria-label={`${button.name}, ${gems(state.cost)} gems: ${button.what(state.lasts)}${why ? `. ${why}` : ""}`}
            onClick={() => {
              if (why) return;
              act(() => session.client.boost(view.id, button.boost));
            }}
          >
            <Art name={button.art} size={30} />
            {left > 0 && !on && (
              <span
                className="quick-ring"
                style={{ ["--left" as string]: `${Math.round((100 * left) / Math.max(1, state.cooldown))}%` }}
              />
            )}
            <small>
              {button.name}
              <br />
              {on ? `${seconds(state.until - t)}` : gems(state.cost)}
            </small>
          </button>
        );
      })}
    </div>
  );
}

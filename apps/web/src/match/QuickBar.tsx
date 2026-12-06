import { Boost, type ArtName, type MatchView, type SeatView } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { asMuchText, gems, seconds } from "../lib/names.ts";
import type { ActionProps } from "./actions/rows.ts";

/** A boost as the seat shows it: its price, its recharge, and until when it works. */
type BoostState = SeatView["boosts"][number];

/** The boosts' buttons; what each does, with the server's multipliers (MatchView.gemFeverBP, overdriveBP). */
const boostButtons: Array<{
  boost: Boost;
  name: string;
  art: ArtName;
  what: (lasts: number, view: MatchView) => string;
}> = [
  {
    boost: Boost.GemFever,
    name: "Gem Fever",
    art: "gem",
    what: (lasts, view) => `Your taps mine ${asMuchText(view.gemFeverBP)} for ${lasts} s`,
  },
  {
    boost: Boost.Overdrive,
    name: "Overdrive",
    art: "crystal-forge",
    what: (lasts, view) => `Your buildings mine ${asMuchText(view.overdriveBP)} for ${lasts} s`,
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
  { running, me, serverTime, stock }: { running: boolean; me: SeatView; serverTime: number; stock: number },
): string | null {
  if (!running) return "Not now";
  if (state.until > serverTime) return "Working";
  if (state.readyAt > serverTime) return `Ready in ${seconds(state.readyAt - serverTime)}`;
  if (boost === Boost.Overdrive) {
    // Overdrive does not add up with the Foreman's Overtime: the server says until when Overtime holds it back.
    if (state.blockedUntil > serverTime) return "Overtime on";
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
 * The workshop's boosts, one tap away above the dock in the matches
 * that open the workshop: each shows its price, a ring while it recharges,
 * and glows while it works.
 */
export function QuickBar({ view, me, serverTime, stock, session, act }: ActionProps) {
  const running = view.status === "running";
  return (
    <div className="quick-bar" role="group" aria-label="Boosts">
      {boostButtons.map((button) => {
        const state = me.boosts[button.boost];
        if (!state) return null;
        const on = state.until > serverTime;
        const left = state.readyAt > serverTime ? state.readyAt - serverTime : 0;
        const why = boostWhy(button.boost, state, { running, me, serverTime, stock });
        const what = button.what(state.lasts, view);
        return (
          <button
            type="button"
            key={button.boost}
            className={`quick ${quickTone(on, why)}`}
            aria-disabled={why !== null}
            title={`${button.name}: ${what}${why ? ` (${why})` : ""}`}
            aria-label={`${button.name}, ${gems(state.cost)} gems: ${what}${why ? `. ${why}` : ""}`}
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
              {on ? `${seconds(state.until - serverTime)}` : gems(state.cost)}
            </small>
          </button>
        );
      })}
    </div>
  );
}

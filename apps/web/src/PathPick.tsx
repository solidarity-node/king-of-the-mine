import { Building, Fork, Upgrade, type ArtName, type MatchView, type SeatView } from "@clickerwars/core";
import type { ActionProps, ActionRow } from "./ActionTiles.tsx";
import { Art } from "./Art.tsx";
import { gems, perSecond, seconds } from "./names.ts";

// The paths at milestones (way A of
// public/mockups/paths.html): when a fork opens, two cards come up over the
// match; the player takes one, or decides later in the Build or Click sheet.
// What each path gives comes from the match as the server computed it
// (SeatView.pathGain); these texts only say it in plain words.

type Style = "Steady" | "Expand" | "Taps" | "Late";

interface PathText {
  name: string;
  style: Style;
  art: ArtName;
  effect: string;
  /** What it gives now, from the server's estimate. */
  gain: (g: number, view: MatchView) => string;
}

interface ForkText {
  fork: Fork;
  /** The sheet where a fork left for later waits. */
  sheet: "Build" | "Click";
  reached: (me: SeatView) => string;
  paths: [PathText, PathText];
}

const tap = (g: number) => `+${gems(g, 1)} gems a tap`;

export const forks: ForkText[] = [
  {
    fork: Fork.Prospectors,
    sheet: "Build",
    reached: (me) => `${me.buildings[Building.Prospector] ?? 0} Prospectors!`,
    paths: [
      { name: "Deep Veins", style: "Steady", art: "prospector", effect: "Your Prospectors mine more, until the end.", gain: (g) => `+${perSecond(g)} now` },
      { name: "Cheap Picks", style: "Expand", art: "mine-shaft", effect: "Prospectors and Mine Shafts cost less from now on.", gain: (g) => `${gems(g)} gems off the next Prospector` },
    ],
  },
  {
    fork: Fork.Pickaxe,
    sheet: "Click",
    reached: (me) => `Pickaxe level ${me.upgrades[Upgrade.Pickaxe]}!`,
    paths: [
      { name: "Golden Pick", style: "Taps", art: "gem", effect: "The same bonus on every tap: best early.", gain: tap },
      { name: "Steady Hand", style: "Steady", art: "gem", effect: "Every tap mines more, and more as your taps grow: best late.", gain: (g) => `${tap(g)} now` },
    ],
  },
  {
    fork: Fork.Instinct,
    sheet: "Click",
    reached: (me) => `Instinct level ${me.upgrades[Upgrade.Instinct]}!`,
    paths: [
      { name: "Sharp Instinct", style: "Steady", art: "sprite-swarm", effect: "Instinct gives each tap a bigger share of your mining.", gain: (g) => `${tap(g)} now` },
      {
        name: "Final Rush",
        style: "Late",
        art: "sprite-swarm",
        effect: "Your taps mine more at the very end of the match.",
        gain: (g, view) => `${tap(g)} in the last ${seconds(view.finalRushSeconds)}`,
      },
    ],
  },
];

/** The name of the path a seat took at a fork, or null. */
export const pathName = (seat: SeatView, f: Fork) => forks[f]?.paths[(seat.paths?.[f] ?? 0) - 1]?.name ?? null;

const nameOf = (s: SeatView) => s.name || `Player #${s.playerId}`;

/** The first fork open for the player that they have not left for later. */
function openFork(props: ActionProps, later: number[]): ForkText | null {
  if (props.view.status !== "running") return null;
  return forks.find((f) => props.me.forkOpen?.[f.fork] && !later.includes(f.fork)) ?? null;
}

/** The two cards of a fork, over the match, at the milestone. */
export function PathPick({ props, later, onLater }: { props: ActionProps; later: number[]; onLater: (f: Fork) => void }) {
  const f = openFork(props, later);
  if (!f) return null;
  const { view, me, target, act, session } = props;
  const theirs = target ? pathName(target, f.fork) : null;
  return (
    <>
      <div className="pick-scrim" onClick={() => onLater(f.fork)} />
      <section className="pick" role="dialog" aria-labelledby="pick-title">
        <h3 id="pick-title">{f.reached(me)}</h3>
        <p>Pick a path for the rest of the match. It is free{target ? `, and ${nameOf(target)} will see it` : ""}.</p>
        <div className="pick-cards">
          {f.paths.map((p, i) => (
            <button key={p.name} className={`pick-card ${p.style}`} onClick={() => act(() => session.client.choosePath(view.id, f.fork, i + 1))}>
              <Art name={p.art} size={46} />
              <span className={`path-tag ${p.style}`}>{p.style}</span>
              <b>{p.name}</b>
              <small>{p.effect}</small>
              <small className="pick-gain">{p.gain(me.pathGain?.[f.fork]?.[i] ?? 0, view)}</small>
            </button>
          ))}
        </div>
        {target && theirs && (
          <p className="pick-them">
            {nameOf(target)} took <b>{theirs}</b>.
          </p>
        )}
        <button className="pick-later" onClick={() => onLater(f.fork)}>
          Decide later, in {f.sheet}
        </button>
      </section>
    </>
  );
}

/** The forks waiting in a sheet: one row each, with a button per path. */
export function pathRows(props: ActionProps, sheet: ForkText["sheet"]): ActionRow[] {
  const { view, me } = props;
  if (view.status !== "running") return [];
  return forks
    .filter((f) => f.sheet === sheet && me.forkOpen?.[f.fork])
    .map((f) => ({
      key: `path${f.fork}`,
      art: f.paths[0].art,
      name: `${f.reached(me).replace(/!$/, "")}: pick a path`,
      badge: "Free",
      what: f.paths.map((p, i) => `${p.name}: ${p.gain(me.pathGain?.[f.fork]?.[i] ?? 0, view)}`).join(" · "),
      help: `${f.paths.map((p) => `${p.name}: ${p.effect}`).join(" ")} A path is free and lasts until the end; you take one of the two, and your opponent sees it.`,
      buttons: f.paths.map((p, i) => ({ label: p.name, why: null, run: () => props.session.client.choosePath(view.id, f.fork, i + 1) })),
    }));
}

/** The paths a seat took, as small chips under its score: the opponent's are in sight. */
export function PathChips({ seat }: { seat: SeatView }) {
  const taken = forks.map((f) => ({ f, path: f.paths[(seat.paths?.[f.fork] ?? 0) - 1] })).filter((x) => x.path);
  if (taken.length === 0) return null;
  return (
    <span className="path-chips">
      {taken.map(({ f, path }) => (
        <span key={f.fork} className={`path-tag ${path!.style}`}>
          {path!.name}
        </span>
      ))}
    </span>
  );
}

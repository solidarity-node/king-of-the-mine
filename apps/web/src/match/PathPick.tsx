import { Building, Fork, Upgrade, type ArtName, type MatchView, type SeatView } from "@kingofthemine/core";
import type { ActionProps, ActionRow } from "./actions/rows.ts";
import { Art } from "../ui/Art.tsx";
import { gems, perSecond, seconds, playerName } from "../lib/names.ts";

// The paths at milestones: when a fork opens, two cards come up over the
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
  gain: (estimate: number, view: MatchView) => string;
}

interface ForkText {
  fork: Fork;
  /** The sheet where a fork left for later waits. */
  sheet: "Build" | "Click";
  reached: (me: SeatView) => string;
  paths: [PathText, PathText];
}

const tap = (gain: number) => `+${gems(gain, 1)} gems a tap`;

export const forks: ForkText[] = [
  {
    fork: Fork.Prospectors,
    sheet: "Build",
    reached: (me) => `${me.buildings[Building.Prospector] ?? 0} Prospectors!`,
    paths: [
      {
        name: "Deep Veins",
        style: "Steady",
        art: "prospector",
        effect: "Your Prospectors mine more, until the end.",
        gain: (estimate) => `+${perSecond(estimate)} now`,
      },
      {
        name: "Cheap Picks",
        style: "Expand",
        art: "mine-shaft",
        effect: "Prospectors and Mine Shafts cost less from now on.",
        gain: (estimate) => `${gems(estimate)} gems off the next Prospector`,
      },
    ],
  },
  {
    fork: Fork.Pickaxe,
    sheet: "Click",
    reached: (me) => `Pickaxe level ${me.upgrades[Upgrade.Pickaxe]}!`,
    paths: [
      { name: "Golden Pick", style: "Taps", art: "gem", effect: "The same bonus on every tap: best early.", gain: tap },
      {
        name: "Steady Hand",
        style: "Steady",
        art: "gem",
        effect: "Every tap mines more, and more as your taps grow: best late.",
        gain: (estimate) => `${tap(estimate)} now`,
      },
    ],
  },
  {
    fork: Fork.Instinct,
    sheet: "Click",
    reached: (me) => `Instinct level ${me.upgrades[Upgrade.Instinct]}!`,
    paths: [
      {
        name: "Sharp Instinct",
        style: "Steady",
        art: "sprite-swarm",
        effect: "Instinct gives each tap a bigger share of your mining.",
        gain: (estimate) => `${tap(estimate)} now`,
      },
      {
        name: "Final Rush",
        style: "Late",
        art: "sprite-swarm",
        effect: "Your taps mine more at the very end of the match.",
        gain: (estimate, view) => `${tap(estimate)} in the last ${seconds(view.finalRushSeconds)}`,
      },
    ],
  },
];

/** The name of the path a seat took at a fork, or null. */
export const pathName = (seat: SeatView, fork: Fork) => forks[fork]?.paths[(seat.paths?.[fork] ?? 0) - 1]?.name ?? null;

/** The first fork open for the player that they have not left for later. */
function openFork(props: ActionProps, later: number[]): ForkText | null {
  if (props.view.status !== "running") return null;
  return forks.find((fork) => props.me.forkOpen?.[fork.fork] && !later.includes(fork.fork)) ?? null;
}

/** The two cards of a fork, over the match, at the milestone. */
export function PathPick({
  props,
  later,
  onLater,
}: {
  props: ActionProps;
  later: number[];
  onLater: (fork: Fork) => void;
}) {
  const fork = openFork(props, later);
  if (!fork) return null;
  const { view, me, target, act, session } = props;
  const theirs = target ? pathName(target, fork.fork) : null;
  return (
    <>
      <div className="pick-scrim" onClick={() => onLater(fork.fork)} />
      <section className="pick" role="dialog" aria-labelledby="pick-title">
        <h3 id="pick-title">{fork.reached(me)}</h3>
        <p>
          Pick a path for the rest of the match. It is free{target ? `, and ${playerName(target)} will see it` : ""}.
        </p>
        <div className="pick-cards">
          {fork.paths.map((path, i) => (
            <button
              type="button"
              key={path.name}
              className={`pick-card ${path.style}`}
              onClick={() => act(() => session.client.choosePath(view.id, fork.fork, i + 1))}
            >
              <Art name={path.art} size={46} />
              <span className={`path-tag ${path.style}`}>{path.style}</span>
              <b>{path.name}</b>
              <small>{path.effect}</small>
              <small className="pick-gain">{path.gain(me.pathGain?.[fork.fork]?.[i] ?? 0, view)}</small>
            </button>
          ))}
        </div>
        {target && theirs && (
          <p className="pick-them">
            {playerName(target)} took <b>{theirs}</b>.
          </p>
        )}
        <button type="button" className="pick-later" onClick={() => onLater(fork.fork)}>
          Decide later, in {fork.sheet}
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
    .filter((fork) => fork.sheet === sheet && me.forkOpen?.[fork.fork])
    .map((fork) => ({
      key: `path${fork.fork}`,
      art: fork.paths[0].art,
      name: `${fork.reached(me).replace(/!$/, "")}: pick a path`,
      badge: "Free",
      what: fork.paths
        .map((path, i) => `${path.name}: ${path.gain(me.pathGain?.[fork.fork]?.[i] ?? 0, view)}`)
        .join(" · "),
      help: `${fork.paths.map((path) => `${path.name}: ${path.effect}`).join(" ")} A path is free and lasts until the end; you take one of the two, and your opponent sees it.`,
      buttons: fork.paths.map((path, i) => ({
        label: path.name,
        why: null,
        run: () => props.session.client.choosePath(view.id, fork.fork, i + 1),
      })),
    }));
}

/** The paths a seat took, as small chips under its score: the opponent's are in sight. */
export function PathChips({ seat }: { seat: SeatView }) {
  const taken = forks
    .map((fork) => ({ fork, path: fork.paths[(seat.paths?.[fork.fork] ?? 0) - 1] }))
    .filter((chip) => chip.path);
  if (taken.length === 0) return null;
  return (
    <span className="path-chips">
      {taken.map(({ fork, path }) => (
        <span key={fork.fork} className={`path-tag ${path!.style}`}>
          {path!.name}
        </span>
      ))}
    </span>
  );
}

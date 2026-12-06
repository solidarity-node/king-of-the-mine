// The paths at milestones: the two paths of each
// fork in plain words, and the row of a fork the player left for later, in
// the Build or Click sheet (the cards over the match are in PathPick.tsx).
// What each path gives comes from the match as the server computed it
// (SeatView.pathGain); these texts only say it in plain words.
import { Building, Fork, Upgrade, type ArtName, type MatchView, type SeatView } from "@kingofthemine/core";
import { gems, perSecond, seconds } from "../../lib/names.ts";
import type { ActionProps, ActionRow } from "./rows.ts";

type PathStyle = "Steady" | "Expand" | "Taps" | "Late";

interface PathText {
  name: string;
  style: PathStyle;
  art: ArtName;
  effect: string;
  /** What it gives now, from the server's estimate. */
  gain: (estimate: number, view: MatchView) => string;
}

export interface ForkText {
  fork: Fork;
  /** The sheet where a fork left for later waits. */
  sheet: "Build" | "Click";
  /** The milestone the seat reached, in a few words: "10 Prospectors". */
  reached: (me: SeatView) => string;
  paths: [PathText, PathText];
}

const tap = (gain: number) => `+${gems(gain, 1)} gems a tap`;

/** The forks and their two paths, in the order of the Fork enum. */
export const forks: ForkText[] = [
  {
    fork: Fork.Prospectors,
    sheet: "Build",
    reached: (me) => `${me.buildings[Building.Prospector] ?? 0} Prospectors`,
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
    reached: (me) => `Pickaxe level ${me.upgrades[Upgrade.Pickaxe]}`,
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
    reached: (me) => `Instinct level ${me.upgrades[Upgrade.Instinct]}`,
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

/** The forks waiting in a sheet: one row each, with a button per path. */
export function pathRows(props: ActionProps, sheet: ForkText["sheet"]): ActionRow[] {
  const { view, me } = props;
  if (view.status !== "running") return [];
  return forks
    .filter((fork) => fork.sheet === sheet && me.forkOpen?.[fork.fork])
    .map((fork) => ({
      key: `path${fork.fork}`,
      art: fork.paths[0].art,
      name: `${fork.reached(me)}: pick a path`,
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

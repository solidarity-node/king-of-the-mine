// The ad break: a video ad after every second
// match the player finishes, when they leave its result. Never during a
// match, and never for a player who owns No ads, a premium item of the shop.
// The server says which ads play (its ADS setting): none, or during the test
// a 5-second placeholder standing in for the ad network's video. The count
// lives in this browser.

import { useSyncExternalStore } from "react";
import type { AdsView } from "@clickerwars/core";

/** Matches finished between two ads. */
export const adEvery = 2;
const key = "clickerwars.ads";

interface Count {
  /** Matches finished since the last ad. */
  since: number;
  /** The last matches counted, so a match counts once. */
  seen: number[];
}

let config: AdsView = { mode: "off", noAds: false };
/** What runs when the ad on screen ends; null when none plays. */
let onEnd: (() => void) | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(): Count {
  try {
    const c = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Count>;
    return { since: c.since ?? 0, seen: c.seen ?? [] };
  } catch {
    return { since: 0, seen: [] };
  }
}

function save(c: Count) {
  try {
    localStorage.setItem(key, JSON.stringify(c));
  } catch {
    // Storage blocked: the count starts again with the page.
  }
}

/** What the server said: which ads play, and whether the player owns No ads. */
export function configureAds(v: Partial<AdsView>) {
  config = { ...config, ...v };
}

/** Counts a match the player finished, once. */
export function countMatch(id: number) {
  const c = load();
  if (c.seen.includes(id)) return;
  save({ since: c.since + 1, seen: [...c.seen, id].slice(-20) });
}

/** Runs `then` after the ad when one is due, or at once. */
export function afterMatch(then: () => void) {
  if (onEnd) return;
  if (config.mode === "off" || config.noAds || load().since < adEvery) return then();
  onEnd = () => {
    onEnd = null;
    save({ ...load(), since: 0 });
    emit();
    then();
  };
  emit();
}

/** The end of the ad on screen, or null when none plays. */
export function useAdBreak(): (() => void) | null {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => onEnd,
  );
}

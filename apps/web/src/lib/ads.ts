// The ad break: a video ad once the player has
// finished as many matches as the server says (AdsView.every), when they
// leave the result. Never during a match, and never for a player who owns
// No ads, a premium item of the shop. The server says which ads play (its
// ADS setting): none, or during the test a short placeholder standing in for
// the ad network's video. The count lives in this browser.

import { useSyncExternalStore } from "react";
import type { AdsView } from "@kingofthemine/core";

const key = "kingofthemine.ads";

interface Count {
  /** Matches finished since the last ad. */
  since: number;
  /** The last matches counted, so a match counts once. */
  seen: number[];
}

// No ad until the server says which ads play and how often (GET /ads).
let config: AdsView = { mode: "off", noAds: false, every: 0 };
/** What runs when the ad on screen ends; null when none plays. */
let onEnd: (() => void) | null = null;
const listeners = new Set<() => void>();
const emit = () => {
  for (const listener of listeners) listener();
};

function load(): Count {
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? "{}") as Partial<Count>;
    return { since: saved.since ?? 0, seen: saved.seen ?? [] };
  } catch {
    return { since: 0, seen: [] };
  }
}

function save(count: Count) {
  try {
    localStorage.setItem(key, JSON.stringify(count));
  } catch {
    // Storage blocked: the count starts again with the page.
  }
}

/** What the server said: which ads play, and whether the player owns No ads. */
export function configureAds(ads: Partial<AdsView>) {
  config = { ...config, ...ads };
}

/** Counts a match the player finished, once. */
export function countMatch(id: number) {
  const count = load();
  if (count.seen.includes(id)) return;
  save({ since: count.since + 1, seen: [...count.seen, id].slice(-20) });
}

/** Runs `then` after the ad when one is due, or at once. */
export function afterMatch(then: () => void) {
  if (onEnd) return;
  if (config.mode === "off" || config.noAds || load().since < config.every) return then();
  onEnd = () => {
    onEnd = null;
    save({ ...load(), since: 0 });
    emit();
    then();
  };
  emit();
}

/** Calls `listener` when an ad starts or ends; returns what stops it. One function for every render, so React subscribes once. */
function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

const adEnd = () => onEnd;

/** The end of the ad on screen, or null when none plays. */
export function useAdBreak(): (() => void) | null {
  return useSyncExternalStore(subscribe, adEnd);
}

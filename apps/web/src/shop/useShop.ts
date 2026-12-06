import { useEffect, useState } from "react";
import { messageOf, noAdsItem, type ChallengesView, type ShopView } from "@kingofthemine/core";
import { configureAds } from "../lib/ads.ts";
import type { Session } from "../lib/session.ts";
import { play } from "../lib/sound.ts";

/**
 * The shop as the server sends it, read again when the stall runs out at
 * midnight UTC; the requests that change it, with their note, their sound
 * and their error.
 */
export function useShop(session: Session, onLooks: (view: ChallengesView) => void) {
  const [shop, setShop] = useState<ShopView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** A short note after a purchase, gone after a few seconds. */
  const [note, setNote] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  useEffect(() => {
    session.server
      .shop()
      .then(setShop)
      .catch((e) => setError(messageOf(e)));
  }, [session]);
  // The stall's countdown; at midnight UTC, a new stall.
  useEffect(() => {
    const timer = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);
  const endsAt = shop?.trader.endsAt ?? 0;
  const expired = endsAt > 0 && now >= endsAt;
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new stall time (endsAt) that is already over asks again, as the moment the countdown runs out does
  useEffect(() => {
    if (expired)
      void session.server
        .shop()
        .then(setShop)
        .catch(() => undefined);
  }, [expired, endsAt, session]);
  // A purchase of No ads stops the ad break at once.
  useEffect(() => {
    if (shop) configureAds({ noAds: shop.items.some((item) => item.id === noAdsItem && item.owned) });
  }, [shop]);
  useEffect(() => {
    if (!note) return;
    const timer = setTimeout(() => setNote(null), 2800);
    return () => clearTimeout(timer);
  }, [note]);

  /** Runs a request; `done` is the note when it succeeds, `bought` plays the sound of a purchase. */
  const request = async <T>(fn: () => Promise<T>, apply: (value: T) => void, done?: string, bought = false) => {
    setBusy(true);
    setError(null);
    try {
      apply(await fn());
      if (done) setNote(done);
      if (bought) play("buy");
    } catch (e) {
      setError(messageOf(e));
      play("nope");
    } finally {
      setBusy(false);
    }
  };
  /** A request that answers with the shop. */
  const run = (fn: () => Promise<ShopView>, done?: string, bought = false) => request(fn, setShop, done, bought);
  /** A request that answers with the challenges' looks. */
  const runLooks = (fn: () => Promise<ChallengesView>, done?: string, bought = false) =>
    request(fn, onLooks, done, bought);

  return { shop, busy, error, note, timeLeft: Math.max(0, endsAt - now), run, runLooks };
}

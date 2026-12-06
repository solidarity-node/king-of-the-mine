import { useCallback, useEffect, useRef } from "react";
import type { Session } from "../lib/session.ts";

/** The taps on the troll go to the server together, this often, in milliseconds. */
const sendEvery = 700;

/**
 * Counts the taps on the troll and sends them together, a few times
 * a second: one move for many taps. Returns the function that counts one tap.
 */
export function useTrollHits(session: Session, matchId: number): () => void {
  // The timer reads these at each tick, so that a new read of the match does not restart it.
  const latest = useRef({ session, matchId });
  latest.current = { session, matchId };
  const hits = useRef(0);
  useEffect(() => {
    const timer = setInterval(() => {
      const count = hits.current;
      if (count === 0) return;
      hits.current = 0;
      latest.current.session.client.hitTroll(latest.current.matchId, count).catch(() => undefined);
    }, sendEvery);
    return () => clearInterval(timer);
  }, []);
  return useCallback(() => {
    hits.current++;
  }, []);
}

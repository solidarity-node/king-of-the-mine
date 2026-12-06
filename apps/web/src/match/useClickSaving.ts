import { useEffect, useRef } from "react";
import type { ClickBatcher } from "@kingofthemine/core";
import { reportClicks, type Session } from "../lib/session.ts";

/** Mined gems are saved on their own once the oldest has waited this long for a move to carry it, in milliseconds. */
const saveEvery = 1_500;
/** The click count goes to the server's statistics this often, in milliseconds. */
const reportEvery = 15_000;

/**
 * Saves the gems mined by hand while the match runs. They leave with the next
 * move (GameClient); when no move comes, they are saved on their own every
 * second or two, so that the opponent sees them, and a last time once time is
 * up: the server takes them for a few more seconds (MatchView.mineGrace),
 * so the clicks of the last seconds count. The number of clicks goes to the server's statistics now and then.
 */
export function useClickSaving({
  session,
  id,
  batcher,
  running,
  endAt,
  offset,
  refresh,
}: {
  session: Session;
  id: number;
  batcher: ClickBatcher;
  running: boolean;
  /** When the match ends, in server time. */
  endAt: number;
  /** Server time minus local time. */
  offset: number;
  /** Reads the match again, once gems were saved. */
  refresh: () => void;
}): void {
  // The timer reads these at each tick, so that a new read of the match does not restart it.
  const latest = useRef({ endAt, offset, refresh });
  latest.current = { endAt, offset, refresh };
  useEffect(() => {
    if (!running) return;
    let lastSaved = false;
    let reported = 0;
    let reportedAt = Date.now();
    const report = () => {
      if (batcher.clicks === reported) return;
      reported = batcher.clicks;
      reportedAt = Date.now();
      reportClicks(session, id, reported);
    };
    const save = () => {
      batcher
        .flush()
        .catch(() => undefined)
        .finally(() => latest.current.refresh());
      report();
    };
    const timer = setInterval(() => {
      const left = latest.current.endAt - (Date.now() / 1000 + latest.current.offset);
      if (Date.now() - reportedAt >= reportEvery) report();
      if (batcher.counts.pending === 0) return;
      if (left <= 0 && !lastSaved) {
        lastSaved = true;
        save();
      } else if (left > 0 && batcher.pendingAge >= saveEvery) {
        save();
      }
    }, 500);
    return () => {
      clearInterval(timer);
      batcher.flush().catch(() => undefined);
      report();
    };
  }, [running, batcher, session, id]);
}

import { useCallback, useEffect, useRef, useState } from "react";
import { messageOf, type MatchReader, type MatchView, type PendingTx, type TxQueue } from "@kingofthemine/core";

/** The local clock in Unix seconds, ticking at `hz`. */
export function useNow(hz = 10): number {
  const [now, setNow] = useState(() => Date.now() / 1000);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now() / 1000), 1000 / hz);
    return () => clearInterval(id);
  }, [hz]);
  return now;
}

export interface LiveMatch {
  view: MatchView | null;
  /** Server time minus local time when the view was read. */
  offset: number;
  /** Local time (ms) when the read of the current view started. */
  readAt: number;
  error: string | null;
  refresh: () => void;
}

/** Reads a match every `everyMs`, and on demand. */
export function useMatch(reader: MatchReader, id: number, everyMs = 1000): LiveMatch {
  const [view, setView] = useState<MatchView | null>(null);
  const [offset, setOffset] = useState(0);
  const [readAt, setReadAt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const tick = useRef(0);

  const refresh = useCallback(() => {
    const mine = ++tick.current;
    const started = Date.now();
    reader
      .match(id)
      .then((fresh) => {
        if (mine !== tick.current) return; // a newer read is on its way
        setView(fresh);
        setOffset(fresh.now - Date.now() / 1000);
        setReadAt(started);
        setError(null);
      })
      .catch((e: unknown) => setError(messageOf(e)));
  }, [reader, id]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, everyMs);
    return () => clearInterval(timer);
  }, [refresh, everyMs]);

  return { view, offset, readAt, error, refresh };
}

export function usePending(queue: TxQueue): PendingTx[] {
  const [pending, setPending] = useState<PendingTx[]>([]);
  useEffect(() => queue.subscribe(setPending), [queue]);
  return pending;
}

/** Calls `load` now and every `everyMs`; `deps` are the values `load` reads, and start it again when they change. */
export function usePolling<T>(load: () => Promise<T>, everyMs: number, deps: unknown[]): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () =>
      load()
        .then((fresh) => alive && setValue(fresh))
        .catch(() => undefined);
    run();
    const timer = setInterval(run, everyMs);
    return () => {
      alive = false;
      clearInterval(timer);
    };
    // biome-ignore lint/correctness/useExhaustiveDependencies: the caller lists what `load` reads in `deps`; `load` itself is a new closure at each render and must not restart the polling
  }, deps);
  return value;
}

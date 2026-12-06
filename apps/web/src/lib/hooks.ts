import { useCallback, useEffect, useRef, useState } from "react";
import {
  messageOf,
  type MatchReader,
  type MatchView,
  type PendingRequest,
  type RequestQueue,
} from "@kingofthemine/core";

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
  const latestRead = useRef(0);

  const refresh = useCallback(() => {
    const thisRead = ++latestRead.current;
    const started = Date.now();
    reader
      .match(id)
      .then((fresh) => {
        if (thisRead !== latestRead.current) return; // a newer read is on its way
        setView(fresh);
        setOffset(fresh.now - Date.now() / 1000);
        setReadAt(started);
        setError(null);
      })
      .catch((failure: unknown) => setError(messageOf(failure)));
  }, [reader, id]);

  useEffect(() => {
    refresh();
    const timer = setInterval(refresh, everyMs);
    return () => clearInterval(timer);
  }, [refresh, everyMs]);

  return { view, offset, readAt, error, refresh };
}

export function usePending(queue: RequestQueue): PendingRequest[] {
  const [pending, setPending] = useState<PendingRequest[]>([]);
  useEffect(() => queue.subscribe(setPending), [queue]);
  return pending;
}

/**
 * Calls `load` now, then every `everyMs` (only once when it is null), and
 * hands each value to `onValue`; stops once `until` says a value is the last
 * one needed. Returns what stops it. The hooks wrap it; the tests call it
 * with fake timers.
 */
export function pollEvery<T>(
  load: () => Promise<T>,
  everyMs: number | null,
  onValue: (value: T) => void,
  until?: () => ((value: T) => boolean) | undefined,
): () => void {
  let alive = true;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = () => {
    alive = false;
    clearInterval(timer);
  };
  const run = () =>
    load()
      .then((fresh) => {
        if (!alive) return;
        onValue(fresh);
        if (until?.()?.(fresh)) stop();
      })
      .catch(() => undefined);
  void run();
  if (everyMs !== null) timer = setInterval(run, everyMs);
  return stop;
}

/**
 * Calls `load` now and every `everyMs` (once when it is null), until
 * `until` holds for a value. A new `load` starts it again: keep it with
 * useCallback, listing what it reads.
 */
export function usePolling<T>(load: () => Promise<T>, everyMs: number | null, until?: (value: T) => boolean): T | null {
  const [value, setValue] = useState<T | null>(null);
  // The test of the end is read when a value comes, so that a new closure at each render does not restart the polling.
  const latestUntil = useRef(until);
  latestUntil.current = until;
  useEffect(() => pollEvery(load, everyMs, setValue, () => latestUntil.current), [load, everyMs]);
  return value;
}

/** Callbacks that run later, and what drops the ones still waiting. */
export interface Later {
  later: (run: () => void, ms: number) => void;
  dropAll: () => void;
}

/** Runs callbacks after a delay, and drops those still waiting on `dropAll`. The hook wraps it; the tests call it with fake timers. */
export function laterTimers(): Later {
  const waiting = new Set<ReturnType<typeof setTimeout>>();
  return {
    later: (run, ms) => {
      const timer = setTimeout(() => {
        waiting.delete(timer);
        run();
      }, ms);
      waiting.add(timer);
    },
    dropAll: () => {
      for (const timer of waiting) clearTimeout(timer);
      waiting.clear();
    },
  };
}

/** Runs a callback after a delay, unless the component is gone by then: no state set on an unmounted one. */
export function useLater(): Later["later"] {
  const timers = useRef<Later | null>(null);
  timers.current ??= laterTimers();
  useEffect(() => {
    const own = timers.current;
    return () => own?.dropAll();
  }, []);
  return useCallback((run: () => void, ms: number) => timers.current?.later(run, ms), []);
}

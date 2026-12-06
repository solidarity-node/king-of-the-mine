import { useState } from "react";
import { messageOf, type GameClient, type MatchView, type SeatView } from "@kingofthemine/core";

/** Where "Are you sure?" came from: ‹, to go home after ("leave"), or the menu's Surrender; null when it is closed. */
export type Quitting = "leave" | "surrender" | null;

/** A player surrenders in the countdown or the match, once; after that, ‹ simply goes home. */
export const canSurrender = (view: MatchView, me: SeatView) =>
  !me.surrendered && (view.status === "running" || view.status === "starting");

/** Surrendering: the "Are you sure?" dialog, and the surrender it confirms. */
export function useSurrender({
  client,
  onLeave,
  onError,
  refresh,
}: {
  client: GameClient;
  /** Goes home. */
  onLeave: () => void;
  /** Shows what went wrong, or clears it with null. */
  onError: (message: string | null) => void;
  /** Reads the match again. */
  refresh: () => void;
}) {
  const [quitting, setQuitting] = useState<Quitting>(null);
  const [surrendering, setSurrendering] = useState(false);
  /** Surrenders; from ‹, then goes home, even if the match ended meanwhile. */
  const surrender = (matchId: number, home: boolean) => {
    setSurrendering(true);
    onError(null);
    client
      .surrender(matchId)
      .then(
        () => (home ? onLeave() : undefined),
        (failure: unknown) => (home ? onLeave() : onError(messageOf(failure))),
      )
      .finally(() => {
        setSurrendering(false);
        setQuitting(null);
        if (!home) refresh();
      });
  };
  return { quitting, setQuitting, surrendering, surrender };
}

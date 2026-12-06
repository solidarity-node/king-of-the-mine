import { useState } from "react";
import { messageOf, type GameClient, type MatchView, type SeatView } from "@kingofthemine/core";

/** Where "Are you sure?" came from: ‹, to go home after ("leave"), or the menu's Surrender; null when it is closed. */
export type Quitting = "leave" | "surrender" | null;

/** A player gives up in the countdown or the match, once; after that, ‹ simply goes home. */
export const canGiveUp = (view: MatchView, me: SeatView) =>
  !me.surrendered && (view.status === "running" || view.status === "starting");

/** Giving a match up: the "Are you sure?" dialog, and the surrender it confirms. */
export function useGiveUp({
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
  const [givingUp, setGivingUp] = useState(false);
  /** Gives the match up; from ‹, then goes home, even if the match ended meanwhile. */
  const giveUp = (matchId: number, home: boolean) => {
    setGivingUp(true);
    onError(null);
    client
      .surrender(matchId)
      .then(
        () => (home ? onLeave() : undefined),
        (e: unknown) => (home ? onLeave() : onError(messageOf(e))),
      )
      .finally(() => {
        setGivingUp(false);
        setQuitting(null);
        if (!home) refresh();
      });
  };
  return { quitting, setQuitting, givingUp, giveUp };
}

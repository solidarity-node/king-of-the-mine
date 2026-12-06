import { useEffect, useRef, useState } from "react";
import type { Format, Length, QueueStatus, Race } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";

/** The queue of "Find a player" while the player waits in it. */
export type Waiting = Extract<QueueStatus, { status: "waiting" }>;

/**
 * "Find a player": the server pairs players who want the same match; bots
 * fill the seats after a while. While the player waits, the queue is asked
 * again every 1.5 s, and the match opens once it is found.
 */
export function useFindPlayer({
  session,
  onOpen,
  run,
}: {
  session: Session;
  onOpen: (id: number) => void;
  /** Runs a request and shows its error. */
  run: (action: () => Promise<unknown>) => Promise<void>;
}) {
  const [finding, setFinding] = useState<Waiting | null>(null);
  const follow = (status: QueueStatus) => {
    if (status.status === "found") {
      setFinding(null);
      onOpen(status.matchId);
    } else setFinding(status.status === "waiting" ? status : null);
  };
  // The timer follows the queue with the latest `follow`, so that a new render does not restart it.
  const latestFollow = useRef(follow);
  latestFollow.current = follow;
  const searching = finding !== null;
  useEffect(() => {
    if (!searching) return;
    const timer = setInterval(
      () =>
        session.server
          .queueStatus()
          .then((status) => latestFollow.current(status))
          .catch(() => undefined),
      1500,
    );
    return () => clearInterval(timer);
  }, [searching, session]);
  const findPlayer = (format: Format, length: Length, race: Race) =>
    run(async () => follow(await session.server.findPlayer(format, length, race)));
  const stopFinding = () => {
    setFinding(null);
    void session.server.leaveQueue().catch(() => undefined);
  };
  return { finding, findPlayer, stopFinding };
}

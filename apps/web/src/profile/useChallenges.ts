// The challenges, streak and achievements of the session's player, as the
// game server counts them.
import { useCallback, useEffect, useState } from "react";
import type { ChallengesView } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";

/** The challenges of the session's player, read again on demand. */
export function useChallenges(session: Session | null) {
  const [view, setView] = useState<ChallengesView | null>(null);
  const reload = useCallback(() => {
    if (!session) return;
    session.server
      .challenges()
      .then(setView)
      .catch(() => undefined);
  }, [session]);
  useEffect(reload, [reload]);
  return { view, setView, reload };
}

// The player's experience and level as the server reads them, and the locks they set on the races.
import type { PlayerProfile } from "@kingofthemine/core";
import { usePolling } from "../lib/hooks.ts";
import type { Session } from "../lib/session.ts";

/** The player's level and what it unlocks, read again every `everyMs`. */
export function useProfile(session: Session, everyMs = 10_000): PlayerProfile | null {
  return usePolling(() => session.server.profile(), everyMs, [session, everyMs]);
}

/** The level a race needs that the player lacks, or 0 when it is unlocked (or the level is not known yet). */
export function raceLock(profile: PlayerProfile | null, race: number): number {
  const need = profile?.raceLevels[race] ?? 0;
  return profile && profile.level < need ? need : 0;
}

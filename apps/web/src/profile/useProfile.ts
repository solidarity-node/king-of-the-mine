// The player's experience and level as the server reads them, and the
// locks they set on the races.
import { useCallback } from "react";
import type { PlayerProfile } from "@kingofthemine/core";
import { usePolling } from "../lib/hooks.ts";
import type { Session } from "../lib/session.ts";

/** The player's level and what it unlocks, read again every `everyMs` (once when null), until `until` holds. */
export function useProfile(
  session: Session,
  everyMs: number | null = 10_000,
  until?: (profile: PlayerProfile) => boolean,
): PlayerProfile | null {
  const load = useCallback(() => session.server.profile(), [session]);
  return usePolling(load, everyMs, until);
}

/** The level a race needs that the player lacks, or 0 when it is unlocked (or the level is not known yet). */
export function raceLock(profile: PlayerProfile | null, race: number): number {
  const need = profile?.raceLevels[race] ?? 0;
  return profile && profile.level < need ? need : 0;
}

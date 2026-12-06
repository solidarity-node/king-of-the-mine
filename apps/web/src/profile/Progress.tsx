import { heroName, heroes, type PlayerProfile } from "@kingofthemine/core";
import { usePolling } from "../lib/hooks.ts";
import { races } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";

// Experience and levels: the chain keeps them, the
// server reads them and says what each level unlocks. The app only shows
// them: the level chip, the locks, and the experience a match gave.

/** The player's level and what it unlocks, read again every `everyMs`. */
export function useProfile(session: Session, everyMs = 10_000): PlayerProfile | null {
  return usePolling(() => session.server.profile(), everyMs, [session, everyMs]);
}

/** The level a race needs that the player lacks, or 0 when it is unlocked (or the level is not known yet). */
export function raceLock(profile: PlayerProfile | null, race: number): number {
  const need = profile?.raceLevels[race] ?? 0;
  return profile && profile.level < need ? need : 0;
}

/** The level, its frame, and the experience toward the next one. */
export function LevelChip({ profile }: { profile: PlayerProfile | null }) {
  if (!profile) return null;
  const share = Math.min(1, profile.levelXp / Math.max(1, profile.nextLevelXp));
  return (
    <span
      className={`level-chip ${profile.frame}`}
      title={`${profile.levelXp} / ${profile.nextLevelXp} XP to level ${profile.level + 1}`}
    >
      <b>Lv {profile.level}</b>
      {profile.title && <span className="level-title">{profile.title}</span>}
      <span className="xp-bar" aria-hidden="true">
        <span style={{ width: `${share * 100}%` }} />
      </span>
    </span>
  );
}

/** What a rise from level `from` to level `to` unlocked, as names. */
function unlockedBetween(profile: PlayerProfile, from: number, to: number): string[] {
  const out: string[] = [];
  for (const { race, name } of races) {
    const need = profile.raceLevels[race] ?? 0;
    if (need > from && need <= to) out.push(name);
  }
  for (const hero of heroes) {
    const need = profile.heroLevels[hero] ?? 0;
    if (need > from && need <= to) out.push(`the ${heroName[hero]}`);
  }
  return out;
}

/** The experience a match gave, the level now, and a level up with what it unlocked. */
export function XpGained({
  gained,
  profile,
  before,
}: {
  gained: number;
  profile: PlayerProfile | null;
  before: PlayerProfile | null;
}) {
  const up = profile && before && profile.level > before.level ? profile.level : 0;
  const unlocked = up && profile && before ? unlockedBetween(profile, before.level, profile.level) : [];
  return (
    <div className={`xp-gained ${up ? "up" : ""}`} aria-live="polite">
      <b>+{gained} XP</b>
      {up > 0 && <span className="xp-levelup">Level {up}!</span>}
      {unlocked.length > 0 && <span className="xp-unlocked">Unlocked: {unlocked.join(", ")}</span>}
      {profile && <LevelChip profile={profile} />}
    </div>
  );
}

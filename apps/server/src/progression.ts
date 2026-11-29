// Experience and levels. The chain keeps each
// player's experience: the realm clickerwars/v1 adds it with every result it
// records, and computes the level. The server reads the level there, keeps
// the last one it read, and unlocks races and heroes with it.

import { Race, type KeyValueStorage, type Profile } from "@clickerwars/core";

/** The level that unlocks each race, by Race. */
export const raceLevels: number[] = [1, 1, 3, 5];
/** The level that unlocks each hero, by Hero. */
export const heroLevels: number[] = [1, 2, 1, 4, 1, 5];
/**
 * The level that unlocks each avatar, by its number (avatarArt in
 * packages/core). The chain checks it when a player saves an avatar
 * (avatarLevels in clickerwars/v1, avatars.gno): change both together.
 */
export const avatarLevels: number[] = [1, 1, 3, 5, 1, 2, 1, 4, 1, 5, 10, 25, 50, 100];

const raceNames: Record<Race, string> = {
  [Race.Gnome]: "Gnome Tinkerers",
  [Race.Goblin]: "Goblin Raiders",
  [Race.Dwarf]: "Dwarf Wardens",
  [Race.Sprite]: "Sprite Swarm",
};

/** Why a player of this level cannot play a race, or null. */
export function raceLocked(level: number, race: number): string | null {
  const need = raceLevels[race];
  if (need === undefined || level >= need) return null;
  return `reach level ${need} to play the ${raceNames[race as Race]}`;
}

/** The level each hero needs that a player of this level lacks, 0 for the heroes unlocked. */
export function heroLocks(level: number): number[] {
  return heroLevels.map((need) => (level >= need ? 0 : need));
}

/** A player who never finished a match. */
export const startingProfile: Profile = { xp: 0, level: 1, levelXp: 0, nextLevelXp: 50, title: "", frame: "" };

/** How long a profile read from the chain is trusted before reading it again, in ms. */
const freshFor = 30_000;

/**
 * The last profile read from the chain for each address, kept in the
 * server's store so that a restart, or a chain that does not answer, never
 * locks a player out of what they unlocked.
 */
export class Profiles {
  private readAt = new Map<string, number>();
  private reading = new Map<string, Promise<Profile>>();

  constructor(
    private readonly store: KeyValueStorage,
    /** Reads a profile on chain; null for an address the chain has never seen. */
    private readonly read: (address: string) => Promise<Profile | null>,
  ) {}

  get(address: string): Profile {
    const raw = this.store.get(`profile/${address}`);
    return raw ? (JSON.parse(raw) as Profile) : startingProfile;
  }

  /** Reads the profile on chain now; keeps the last one when the chain does not answer. */
  refresh(address: string): Promise<Profile> {
    let p = this.reading.get(address);
    if (p) return p;
    p = this.read(address)
      .then((profile) => {
        const next = profile ?? startingProfile;
        this.store.set(`profile/${address}`, JSON.stringify(next));
        this.readAt.set(address, Date.now());
        return next;
      })
      .catch(() => this.get(address))
      .finally(() => this.reading.delete(address));
    this.reading.set(address, p);
    return p;
  }

  /** Reads the profile again in the background when the last read is old. */
  refreshSoon(address: string): void {
    if (Date.now() - (this.readAt.get(address) ?? 0) > freshFor) void this.refresh(address);
  }
}

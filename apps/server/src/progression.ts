// Experience and levels. The server counts the
// experience of every match it settles (game/xp.ts) and keeps each player's,
// under their home (homes.ts): it unlocks races and heroes with it. The
// chain keeps the experience of the players on chain only: it gets each
// one's with every result, and, at their first result there, what they
// gained before as a guest. Guests and bots stay off chain.

import { Race, type KeyValueStorage, type Profile } from "@clickerwars/core";
import { end, type MatchState } from "./game/match.ts";
import { dailyWinMinPlay, dayOf, matchXP, profileOf, rewardMinPlay } from "./game/xp.ts";

/** The level that unlocks each race, by Race. */
export const raceLevels: number[] = [1, 1, 3, 5];
/** The level a signed-in player needs for a ranked match: the same as rankedLevel in clickerwars/v1, which checks it on chain. */
export const rankedLevel = 5;
/** The level that unlocks each hero, by Hero. */
export const heroLevels: number[] = [1, 2, 1, 4, 1, 5];
/**
 * The level that unlocks each avatar, by its number (avatarArt in
 * packages/core). The chain checks it when a player saves an avatar
 * (avatarLevels in clickerwars/v1, avatars.gno): change both together.
 */
export const avatarLevels: number[] = [1, 1, 3, 5, 1, 2, 1, 4, 1, 5, 10, 25, 50, 100];

const raceNames: Record<Race, string> = {
  [Race.Gnome]: "Crystal Growers",
  [Race.Goblin]: "Gem Slimes",
  [Race.Dwarf]: "Rock Golems",
  [Race.Sprite]: "Spark Wisps",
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
export const startingProfile: Profile = profileOf(0);

interface Experience {
  xp: number;
  /** The day of the last daily win bonus (dayOf), -1 before any. */
  winDay: number;
  /** Whether the chain has the experience gained off chain, before the player's first result there. */
  carried: boolean;
}

/** Each player's experience, kept by the server under their home. */
export class Profiles {
  constructor(
    private readonly store: KeyValueStorage,
    /** The home of a key (homes.ts): every key of a player shares it. */
    private readonly home: (address: string) => string,
  ) {}

  private load(home: string): Experience {
    const raw = this.store.get(`xp/${home}`);
    if (raw) return JSON.parse(raw) as Experience;
    // Until 1 December the chain kept the experience, and the server the last
    // level it read there: that experience is on chain already.
    const read = this.store.get(`profile/${home}`);
    return read ? { xp: (JSON.parse(read) as Profile).xp, winDay: -1, carried: true } : { xp: 0, winDay: -1, carried: false };
  }

  private save(home: string, e: Experience) {
    this.store.set(`xp/${home}`, JSON.stringify(e));
  }

  /** The home under which the experience of key address is kept. */
  homeOf(address: string): string {
    return this.home(address);
  }

  get(address: string): Profile {
    return profileOf(this.load(this.home(address)).xp);
  }

  /**
   * Counts the experience of a settled match for each player but the bots,
   * after the challenges (their bonusXP): writes it on the seat (xp, and
   * xpBefore, what the player had) and adds it to the player's.
   */
  settle(m: MatchState) {
    const played = end(m) - m.startAt;
    const today = dayOf(end(m));
    for (const s of m.seats) {
      if (s.bot) continue;
      const home = this.home(s.address);
      const e = this.load(home);
      const won = m.winner >= 0 && s.team === m.winner;
      const firstWin = won && played >= dailyWinMinPlay && e.winDay !== today;
      s.xpBefore = e.xp;
      // Under two minutes of play, a match gives nothing (rewardMinPlay).
      s.xp = played >= rewardMinPlay ? matchXP(played, won, firstWin, s.bonusXP ?? 0) : 0;
      e.xp += s.xp;
      if (firstWin) e.winDay = today;
      this.save(home, e);
    }
  }

  /**
   * The experience to carry to the chain at a player's first result there:
   * what they had before the match of that result (xpBefore), gained off
   * chain; 0 once carried.
   */
  toCarry(address: string, xpBefore: number): number {
    return this.load(this.home(address)).carried ? 0 : Math.max(0, xpBefore);
  }

  /** Notes that the chain has the player's experience from before their first result there. */
  carried(address: string) {
    const home = this.home(address);
    const e = this.load(home);
    if (e.carried) return;
    e.carried = true;
    this.save(home, e);
  }
}

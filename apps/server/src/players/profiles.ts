// Experience and levels. The server counts the
// experience of every match it settles (game/xp.ts) and keeps each player's,
// under their home (homes.ts): it unlocks races and heroes with it
// (game/unlocks.ts). The chain keeps the experience of the players on chain
// only: it gets each one's with every ranked result, and, with it, what they
// gained off chain since (results.ts). Guests and bots stay off chain.

import type { KeyValueStorage, Profile } from "@kingofthemine/core";
import { endOf, hasWon, type MatchState } from "../game/match.ts";
import { dailyWinMinPlay, dayOf, matchXP, profileOf, rewardMinPlay } from "../game/xp.ts";
import { isNumber, objectOf, parseJson } from "../shape.ts";

interface Experience {
  xp: number;
  /** The day of the last daily win bonus (dayOf), -1 before any. */
  winDay: number;
}

const isExperience = objectOf({ xp: isNumber, winDay: isNumber });
/** The experience of a profile read on chain, the rest unused here. */
const isProfileRead = objectOf({ xp: isNumber });

/** Each player's experience, kept by the server under their home. */
export class Profiles {
  constructor(
    private readonly store: KeyValueStorage,
    /** The home of a key (homes.ts): every key of a player shares it. */
    private readonly home: (address: string) => string,
  ) {}

  private load(home: string): Experience {
    const raw = this.store.get(`xp/${home}`);
    if (raw) return parseJson(raw, isExperience, "experience");
    // A stored player may have no experience record, only the profile read on chain: that experience is on chain already.
    const read = this.store.get(`profile/${home}`);
    return { xp: read ? parseJson(read, isProfileRead, "profile").xp : 0, winDay: -1 };
  }

  private save(home: string, experience: Experience) {
    this.store.set(`xp/${home}`, JSON.stringify(experience));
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
  countExperience(match: MatchState) {
    const played = endOf(match) - match.startAt;
    const today = dayOf(endOf(match));
    for (const seat of match.seats) {
      if (seat.bot) continue;
      const home = this.home(seat.address);
      const experience = this.load(home);
      const win = hasWon(match, seat);
      const firstWin = win && played >= dailyWinMinPlay && experience.winDay !== today;
      seat.xpBefore = experience.xp;
      // Under two minutes of play, a match gives nothing (rewardMinPlay).
      seat.xp = played >= rewardMinPlay ? matchXP(played, win, firstWin, seat.bonusXP ?? 0) : 0;
      experience.xp += seat.xp;
      if (firstWin) experience.winDay = today;
      this.save(home, experience);
    }
  }
}

// Experience and levels. The server counts the
// experience of every match it settles (game/xp.ts) and keeps each player's,
// under their home (homes.ts): it unlocks races and heroes with it
// (game/unlocks.ts). The chain keeps the experience of the players on chain
// only: it gets each one's with every ranked result, and, with it, what they
// gained off chain since (results.ts). Guests and bots stay off chain.

import type { KeyValueStorage, Profile } from "@kingofthemine/core";
import { end, type MatchState, won } from "../game/match.ts";
import { dailyWinMinPlay, dayOf, matchXP, profileOf, rewardMinPlay } from "../game/xp.ts";

interface Experience {
  xp: number;
  /** The day of the last daily win bonus (dayOf), -1 before any. */
  winDay: number;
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
    // A stored player may have no experience record, only the profile read on chain: that experience is on chain already.
    const read = this.store.get(`profile/${home}`);
    return { xp: read ? (JSON.parse(read) as Profile).xp : 0, winDay: -1 };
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
      const win = won(m, s);
      const firstWin = win && played >= dailyWinMinPlay && e.winDay !== today;
      s.xpBefore = e.xp;
      // Under two minutes of play, a match gives nothing (rewardMinPlay).
      s.xp = played >= rewardMinPlay ? matchXP(played, win, firstWin, s.bonusXP ?? 0) : 0;
      e.xp += s.xp;
      if (firstWin) e.winDay = today;
      this.save(home, e);
    }
  }
}

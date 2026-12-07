// One match at a time per player, on all
// their keys: a player who takes a seat leaves the lobbies they wait in,
// and cannot take one while a match of theirs starts or runs. Bots play
// several matches at once. After surrendering a ranked match, a player waits
// before "Find a player" takes them again.

import { RankedLeaveWait } from "../rules.ts";
import * as MatchEngine from "../match.ts";

export class OneMatchAtATime {
  constructor(
    private readonly matches: () => Iterable<MatchEngine.MatchState>,
    /** The home of a key: every key of a player has the same (homes.ts). */
    private readonly homeOf: (address: string) => string,
  ) {}

  /** Whether a player has a match that starts or runs, on any of their keys. */
  isBusy(address: string, now: number): boolean {
    const home = this.homeOf(address);
    for (const match of this.matches()) {
      const matchStatus = MatchEngine.status(match, now);
      const playing = matchStatus === "starting" || matchStatus === "running";
      if (playing && match.seats.some((seat) => !seat.bot && this.homeOf(seat.address) === home)) return true;
    }
    return false;
  }

  /** The lobbies a player waits in, on any of their keys, but `exceptMatchId`: each with the key seated there. */
  waitingSeats(address: string, now: number, exceptMatchId?: number): Array<{ matchId: number; address: string }> {
    const home = this.homeOf(address);
    const seats: Array<{ matchId: number; address: string }> = [];
    for (const match of this.matches()) {
      if (match.id === exceptMatchId || MatchEngine.status(match, now) !== "lobby") continue;
      for (const seat of match.seats) {
        if (!seat.bot && this.homeOf(seat.address) === home) seats.push({ matchId: match.id, address: seat.address });
      }
    }
    return seats;
  }

  /**
   * Seconds before "Find a player" takes a player again, on any of their
   * keys: RankedLeaveWait after they surrendered a ranked match; 0 when
   * they may queue now.
   */
  queueWait(address: string, now: number): number {
    const home = this.homeOf(address);
    let until = 0;
    for (const match of this.matches()) {
      if (!match.onChain) continue;
      for (const seat of match.seats) {
        if (seat.bot || seat.surrenderedAt === undefined || this.homeOf(seat.address) !== home) continue;
        until = Math.max(until, seat.surrenderedAt + RankedLeaveWait);
      }
    }
    return Math.max(0, until - now);
  }

  /** The match a key plays now, started and not over, with when it ends; null when none. */
  playingNow(address: string, now: number): { id: number; endAt: number } | null {
    for (const match of this.matches()) {
      const matchStatus = MatchEngine.status(match, now);
      if ((matchStatus === "starting" || matchStatus === "running") && MatchEngine.seatOf(match, address)) {
        return { id: match.id, endAt: MatchEngine.endOf(match) };
      }
    }
    return null;
  }
}

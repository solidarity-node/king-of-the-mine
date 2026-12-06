// What a match remembers of what happened: the log the app shows (the last
// entries), and each player's tally for the challenges. Neither changes the match.

import type { LogEntry } from "@kingofthemine/core";
import type { MatchState, SeatState } from "./state.ts";

/**
 * What the match counts for each player, for the challenges. Gems are in milli-gems. A count changes nothing in the
 * match: the challenges read it once the match is settled.
 */
export enum Stat {
  /** Gems mined by tapping the crystal. */
  HandMined,
  /** Gems stolen with raids, and diverted by Rats while they ran. */
  Stolen,
  /** Cave-ins that hit a mine. */
  CaveIns,
  /** Intruders the player chased out of their mine: rats, thieves and rocks, by tapping or with a Hunt. */
  Chased,
  /** Convoys intercepted, with gems taken. */
  Intercepts,
  /** Gems that reached a teammate, sent or by convoy. */
  Sent,
  /** What attacks, interceptions and trolls took: gems, or for Rats and cave-ins the production per second. Read as "lost something". */
  Lost,
  /** Gems that thieves carried over the bridge from the player's mine. */
  RaidLost,
}
/** The number of Stats: the length of a tally. */
export const NumStats = Object.values(Stat).filter((v) => typeof v === "number").length;

/** The log keeps this many entries, the latest. */
const maxLog = 20;

/** Adds n to seat s's tally of `stat`; nothing for a missing seat or n ≤ 0. */
export function addToTally(s: SeatState | undefined, stat: Stat, n: number) {
  if (!s || n <= 0) return;
  s.tally ??= new Array<number>(NumStats).fill(0);
  s.tally[stat] = (s.tally[stat] ?? 0) + n;
}

/** Writes an entry of the log, from seat `from` to seat `to` (-1 for none), and counts it in their tallies. */
export function record(m: MatchState, at: number, what: LogEntry["what"], from: number, to: number, amount: number) {
  const by = m.seats[from];
  const victim = m.seats[to];
  switch (what) {
    case "rats":
      // amount is the production diverted per second: catchUpSeat counts the gems as they flow.
      addToTally(victim, Stat.Lost, amount);
      break;
    case "raid_escaped":
      // What the thieves carried over the bridge; the ones chased dropped their sacks.
      addToTally(by, Stat.Stolen, amount);
      addToTally(victim, Stat.Lost, amount);
      break;
    case "cave_in":
      addToTally(by, Stat.CaveIns, 1);
      addToTally(victim, Stat.Lost, amount);
      break;
    case "trap":
      addToTally(victim, Stat.Lost, amount);
      break;
    case "intercept":
      addToTally(by, Stat.Intercepts, 1);
      addToTally(victim, Stat.Lost, amount);
      break;
    case "send":
    case "convoy":
      addToTally(by, Stat.Sent, amount);
      break;
    case "troll_pillage":
      addToTally(victim, Stat.Lost, amount);
      break;
  }
  m.log.push({ at, what, from, to, amount });
  if (m.log.length > maxLog) m.log = m.log.slice(m.log.length - maxLog);
}

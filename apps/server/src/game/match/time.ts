// The clock of a match: its pace, when it starts and ends, and its status,
// which follows from the server's time; and finding
// a seat.

import type { Status } from "@kingofthemine/core";
import * as R from "../rules.ts";
import { fail, type MatchState, type SeatState } from "./state.ts";

/** The pace of the match's timings: its length, or the story pace in a story level (R.StoryPace). */
export const pace = (m: MatchState) => (m.level ? R.StoryPace : m.length);
export const timings = (m: MatchState) => R.timingsFor(pace(m));
/** How long the match lasts, in seconds: a story level's own length, or the format's. */
const lengthOf = (m: MatchState) => m.seconds ?? R.secondsOf(m.length);
export const full = (m: MatchState) => m.seats.length === R.seatsOf(m.format);
export const start = (m: MatchState) => m.startAt;

/** When the match ends: its full length after the start, or when a team surrendered; 0 before the lobby fills. */
export function end(m: MatchState): number {
  if (m.endedAt !== 0) return m.endedAt;
  return m.startAt === 0 ? 0 : m.startAt + lengthOf(m);
}

/** When the match may be settled: MineGrace seconds after the end, so the last gems mined by hand can still be saved. */
export const settleableAt = (m: MatchState) => end(m) + R.MineGrace;

export function status(m: MatchState, t: number): Status {
  if (m.settled) return "settled";
  if (m.cancelled) return "cancelled";
  if (!full(m)) return t < m.lobbyDeadline ? "lobby" : "cancelled";
  if (m.endedAt !== 0) return "ended";
  if (t < m.startAt) return "starting";
  if (t < m.startAt + lengthOf(m)) return "running";
  return "ended";
}

export function seatOf(m: MatchState, address: string): SeatState | null {
  return m.seats.find((s) => s.address === address) ?? null;
}

/** The seat of the player who sends a move; refuses a player who has none. */
export function callerSeat(m: MatchState, address: string): SeatState {
  return seatOf(m, address) ?? fail("you do not play in this match");
}

/** Seat s's number: its index in m.seats. */
export const seatIndex = (m: MatchState, s: SeatState) => m.seats.indexOf(s);
export const teamSize = (m: MatchState, team: number) => m.seats.filter((s) => s.team === team).length;

/** Races are secret until the lobby is full. */
export const racePublic = (m: MatchState) => full(m);

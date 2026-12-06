// The clock of a match: its pace, when it starts and ends, and its status,
// which follows from the server's time; and finding
// a seat.

import type { Status } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { fail, type MatchState, type SeatState } from "./state.ts";

/** The pace of the match's timings: its length, or the story pace in a story level (Rules.StoryPace). */
export const pace = (match: MatchState) => (match.level ? Rules.StoryPace : match.length);
export const timings = (match: MatchState) => Rules.timingsFor(pace(match));
/** How long the match lasts, in seconds: a story level's own length, or the format's. */
const lengthOf = (match: MatchState) => match.seconds ?? Rules.secondsOf(match.length);
export const isFull = (match: MatchState) => match.seats.length === Rules.seatsOf(match.format);
export const startOf = (match: MatchState) => match.startAt;

/** When the match ends: its full length after the start, or when a team surrendered; 0 before the lobby fills. */
export function endOf(match: MatchState): number {
  if (match.endedAt !== 0) return match.endedAt;
  return match.startAt === 0 ? 0 : match.startAt + lengthOf(match);
}

/** When the match may be settled: MineGrace seconds after the end, so the last gems mined by hand can still be saved. */
export const settleableAt = (match: MatchState) => endOf(match) + Rules.MineGrace;

export function status(match: MatchState, now: number): Status {
  if (match.settled) return "settled";
  if (match.cancelled) return "cancelled";
  if (!isFull(match)) return now < match.lobbyDeadline ? "lobby" : "cancelled";
  if (match.endedAt !== 0) return "ended";
  if (now < match.startAt) return "starting";
  if (now < match.startAt + lengthOf(match)) return "running";
  return "ended";
}

export function seatOf(match: MatchState, address: string): SeatState | null {
  return match.seats.find((seat) => seat.address === address) ?? null;
}

/** The seat of the player who sends a move; refuses a player who has none. */
export function callerSeat(match: MatchState, address: string): SeatState {
  return seatOf(match, address) ?? fail("you do not play in this match");
}

/** The seat's number: its index in match.seats. */
export const indexOfSeat = (match: MatchState, seat: SeatState) => match.seats.indexOf(seat);
export const teamSize = (match: MatchState, team: number) => match.seats.filter((seat) => seat.team === team).length;

/** Races are secret until the lobby is full. */
export const racePublic = (match: MatchState) => isFull(match);

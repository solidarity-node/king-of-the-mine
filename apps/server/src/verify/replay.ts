// The check of a ranked match: its journal, which the
// server publishes once the match is settled, replayed with this referee and
// compared with the result on chain. The chain keeps what the replay starts
// from (format, length, start, seats, races) and what it must end at (scores,
// production, winner), with the journal's sha256. Nothing here trusts the
// game server: only the chain and the code of this repository.

import { Format, Length, type Move, type Race } from "@kingofthemine/core";
import * as MatchEngine from "../game/match.ts";
import { applyMove } from "../game/games/moves.ts";
import { moveOf } from "../http/pipes.ts";
import { arrayOf, type Checked, isNumber, isString, objectOf } from "../shape.ts";

/** What the replay reads of the realm's ResultJSON (r/…/game/v2). */
export const isRecordedResult = objectOf({
  id: isNumber,
  format: isNumber,
  length: isNumber,
  startAt: isNumber,
  endedAt: isNumber,
  winner: isNumber,
  surrenderTeam: isNumber,
  proof: isString,
  players: arrayOf(objectOf({ team: isNumber, race: isNumber, score: isNumber, produced: isNumber })),
});

export type RecordedResult = Checked<typeof isRecordedResult>;

/** A journal line: "<unix second> <seat index> <move as JSON>", as games/journals.ts writes it. */
export interface JournalLine {
  at: number;
  seat: number;
  move: Move;
}

/** Reads a journal's lines; throws at the first line that is not one, with its number. */
export function readJournal(lines: readonly string[]): JournalLine[] {
  return lines.map((line, index) => {
    const parts = /^(\d+) (\d+) (\{.*\})$/.exec(line);
    if (!parts) throw new Error(`journal line ${index + 1} is not "<second> <seat> <move>"`);
    let move: unknown;
    try {
      move = JSON.parse(parts[3]!);
    } catch {
      throw new Error(`journal line ${index + 1}: the move is not JSON`);
    }
    return { at: Number(parts[1]), seat: Number(parts[2]), move: moveOf(move, index) };
  });
}

/** The address a seat gets in the replay: the journal names seats by their index, not by key. */
const seatAddress = (index: number) => `seat${index}`;

/**
 * Plays the match again from what the chain recorded: the same seats, races
 * and start, every move of the journal at its second, then the settlement.
 * Heroes are all unlocked: the journal only holds moves the server accepted,
 * and a hero's lock only refuses a hire, it changes nothing once hired.
 * Throws when a move is refused: the journal does not fit the result.
 */
export function replay(result: RecordedResult, lines: readonly string[]): MatchEngine.MatchState {
  if (result.format !== Format.Duel && result.format !== Format.Teams) throw new Error("unknown format");
  if (result.length !== Length.Short && result.length !== Length.Medium && result.length !== Length.Long) {
    throw new Error("unknown length");
  }
  const joiner = (index: number): MatchEngine.Joiner => ({
    address: seatAddress(index),
    playerId: 0,
    name: `Seat ${index + 1}`,
    race: result.players[index]!.race as Race,
    bot: false,
  });
  const lobbyAt = result.startAt - 1;
  const match = MatchEngine.newMatch(result.id, result.format, result.length, lobbyAt, joiner(0));
  match.seats[0]!.team = result.players[0]!.team;
  for (let index = 1; index < result.players.length; index++) {
    MatchEngine.join(match, joiner(index), result.players[index]!.team, lobbyAt);
  }
  if (!MatchEngine.isFull(match)) throw new Error("the recorded seats do not fill the match");
  match.startAt = result.startAt;

  for (const [index, line] of readJournal(lines).entries()) {
    if (line.seat >= match.seats.length) throw new Error(`journal line ${index + 1}: no seat ${line.seat}`);
    try {
      applyMove(match, seatAddress(line.seat), line.move, line.at);
    } catch (err) {
      throw new Error(`journal line ${index + 1} (${line.move.kind}) is refused: ${(err as Error).message}`);
    }
  }
  MatchEngine.settleMatch(match, MatchEngine.settleableAt(match), lines);
  return match;
}

/** What differs between the replayed match and the result on chain; empty when they agree. */
export function differences(result: RecordedResult, match: MatchEngine.MatchState): string[] {
  const found: string[] = [];
  const check = (what: string, onChain: number | string, replayed: number | string) => {
    if (onChain !== replayed) found.push(`${what}: ${onChain} on chain, ${replayed} replayed`);
  };
  check("proof", result.proof, match.proof ?? "");
  check("end", result.endedAt, MatchEngine.endOf(match));
  check("winner", result.winner, match.winner);
  check("surrendered team", result.surrenderTeam, match.surrenderTeam);
  for (const [index, player] of result.players.entries()) {
    const seat = match.seats[index]!;
    check(`seat ${index + 1} score`, player.score, seat.stock);
    check(`seat ${index + 1} production`, player.produced, seat.produced);
  }
  return found;
}

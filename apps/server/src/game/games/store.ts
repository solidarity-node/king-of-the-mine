// What the referee saves, and where: its players,
// its matches with their journals, the results still to record and its
// counters. Postgres keeps them (db/games.ts); each save carries only what
// changed since the one before.

import type { MatchState, StoredMatch } from "../match.ts";

export interface PlayerRecord {
  id: number;
  address: string;
  name: string;
  bot: boolean;
}

/** A match as saved: its state, and the journal of its moves that Games keeps apart in memory. */
export type SavedMatch = MatchState & { journal?: string[] };

/** A match as read back: saved by this server or an older one, whose missing fields fromStored fills in. */
export type LoadedMatch = StoredMatch & { journal?: string[] };

/** Everything the referee saved, as it reads it back at start. */
export interface SavedGames {
  nextMatchId: number;
  nextPlayerId: number;
  players: PlayerRecord[];
  matches: LoadedMatch[];
  /** Settled matches whose result goes on chain and is not there yet, oldest first. */
  unrecorded: number[];
}

/** What changed since the last save: the store writes only that. */
export interface GamesChanges {
  nextMatchId: number;
  nextPlayerId: number;
  /** The players created since the last save. */
  players: PlayerRecord[];
  /** The matches that changed since the last save, each with its journal. */
  matches: SavedMatch[];
  /** The matches forgotten since the last save (Games keeps a match a week after it is over). */
  forgotten: number[];
  /** Every settled match whose result goes on chain and is not there yet, oldest first. */
  unrecorded: number[];
}

/**
 * Where the referee saves its state. `save` receives live objects: the store
 * copies what it keeps before it returns, since the matches change right
 * after.
 */
export interface GameStore {
  load(): SavedGames | null;
  save(changes: GamesChanges): void;
}

/** What the chain said about a recorded match: whether it was ranked, and the rating change and experience of each seat. */
export interface Recorded {
  ranked: boolean;
  eloDeltas: number[];
  xp: number[];
}

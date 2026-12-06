// The matches on Postgres. The referee keeps its
// matches in memory, and each save gives this store only what changed since
// the one before (Games, game/games/saving.ts): the players created, the
// matches that changed or were forgotten, and the results still to record
// and the counters, written only when they changed. Each match is its own
// write: a newer save of a match replaces the one still waiting.

import type { GameStore, GamesChanges, LoadedMatch, PlayerRecord, SavedGames, SavedMatch } from "../game/games.ts";
import { arrayOf, isBoolean, isNumber, isString, objectOf, optional, type Check } from "../shape.ts";
import type { Sql, Writer } from "./pg.ts";

function statusOf(match: SavedMatch): "settled" | "cancelled" | "open" {
  if (match.settled) return "settled";
  if (match.cancelled) return "cancelled";
  return "open";
}

export const isPlayerRow: Check<PlayerRecord> = objectOf({
  id: isNumber,
  address: isString,
  name: isString,
  bot: isBoolean,
});

/**
 * A match's state as Postgres gives it back, checked for the fields every
 * save had: Games fills in what older saves lack (fromStored).
 */
const hasMatchFields = objectOf({
  id: isNumber,
  format: isNumber,
  length: isNumber,
  createdAt: isNumber,
  lobbyDeadline: isNumber,
  startAt: isNumber,
  settled: isBoolean,
  cancelled: isBoolean,
  seats: arrayOf(objectOf({ address: isString, playerId: isNumber, team: isNumber, race: isNumber })),
  events: arrayOf(objectOf({ id: isNumber, kind: isNumber, arrive: isNumber })),
  journal: optional(arrayOf(isString)),
});
export const isLoadedMatch = (value: unknown): value is LoadedMatch => hasMatchFields(value);

/** A whole save, as the former games.json kept it (db/import.ts). */
export const isSavedGames: Check<SavedGames> = objectOf({
  nextMatchId: isNumber,
  nextPlayerId: isNumber,
  players: arrayOf(isPlayerRow),
  matches: arrayOf(isLoadedMatch),
  unrecorded: arrayOf(isNumber),
});

/** A row of a table, checked: a row of another shape stops the start, rather than a match later. */
function checked<T>(value: unknown, check: Check<T>, what: string): T {
  if (!check(value)) throw new Error(`postgres: ${what} is not as the server saves it`);
  return value;
}

export class PgGameStore implements GameStore {
  /** What the tables hold of the list of results to record and of the counters, as far as this server knows. */
  private unrecordedJson = "[]";
  private counters = { nextMatchId: 0, nextPlayerId: 0 };
  private loaded: SavedGames | null = null;

  constructor(private readonly writer: Writer) {}

  /** Reads the tables, once, at start. */
  async read(sql: Sql) {
    const players = (await sql.query("SELECT id, address, name, bot FROM game_players ORDER BY id")).rows.map(
      (row: unknown) => checked(row, isPlayerRow, "a player"),
    );
    const matches = (await sql.query<{ state: unknown }>("SELECT state FROM matches ORDER BY id")).rows.map((row) =>
      checked(row.state, isLoadedMatch, "a match"),
    );
    const unrecorded = (
      await sql.query<{ match_id: number }>("SELECT match_id FROM unrecorded_matches ORDER BY position")
    ).rows.map((row) => row.match_id);
    const counters = new Map(
      (
        await sql.query<{ name: string; value: number }>("SELECT name, value FROM counters WHERE name LIKE 'games.%'")
      ).rows.map((row) => [row.name, row.value]),
    );
    this.unrecordedJson = JSON.stringify(unrecorded);
    this.counters = {
      nextMatchId: counters.get("games.nextMatchId") ?? 0,
      nextPlayerId: counters.get("games.nextPlayerId") ?? 0,
    };
    if (players.length > 0 || matches.length > 0 || this.counters.nextMatchId > 0) {
      this.loaded = { ...this.counters, players, matches, unrecorded };
    }
  }

  /** What the tables held at start, given once: the referee owns it then, and this store keeps no copy. */
  load(): SavedGames | null {
    const loaded = this.loaded;
    this.loaded = null;
    return loaded;
  }

  save(changes: GamesChanges): void {
    for (const player of changes.players) {
      const { id, address, name, bot } = player;
      this.writer.put(`games:player/${id}`, async (sql) => {
        await sql.query(
          "INSERT INTO game_players (id, address, name, bot) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET address = EXCLUDED.address, name = EXCLUDED.name, bot = EXCLUDED.bot",
          [id, address, name, bot],
        );
        return undefined;
      });
    }
    for (const match of changes.matches) {
      // Written out now: the referee changes the match right after.
      const row = [match.id, statusOf(match), match.createdAt, JSON.stringify(match)];
      this.writer.put(`games:match/${match.id}`, async (sql) => {
        await sql.query(
          "INSERT INTO matches (id, status, created_at, state) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, state = EXCLUDED.state",
          row,
        );
        return undefined;
      });
    }
    for (const matchId of changes.forgotten) {
      this.writer.put(`games:match/${matchId}`, async (sql) => {
        await sql.query("DELETE FROM matches WHERE id = $1", [matchId]);
        return undefined;
      });
    }
    const unrecorded = [...changes.unrecorded];
    const unrecordedJson = JSON.stringify(unrecorded);
    if (unrecordedJson !== this.unrecordedJson) {
      this.writer.put("games:unrecorded", async (sql) => {
        await sql.query("DELETE FROM unrecorded_matches");
        for (const [position, matchId] of unrecorded.entries()) {
          await sql.query("INSERT INTO unrecorded_matches (match_id, position) VALUES ($1, $2)", [matchId, position]);
        }
        return () => {
          this.unrecordedJson = unrecordedJson;
        };
      });
    }
    const counters = { nextMatchId: changes.nextMatchId, nextPlayerId: changes.nextPlayerId };
    if (counters.nextMatchId !== this.counters.nextMatchId || counters.nextPlayerId !== this.counters.nextPlayerId) {
      this.writer.put("games:counters", async (sql) => {
        for (const name of ["nextMatchId", "nextPlayerId"] as const) {
          await sql.query(
            "INSERT INTO counters (name, value) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value",
            [`games.${name}`, counters[name]],
          );
        }
        return () => {
          this.counters = counters;
        };
      });
    }
  }
}

/** The matches kept in memory, copied in and out as Postgres would: for the tests. */
export class MemoryGameStore implements GameStore {
  private saved: SavedGames | null = null;

  load(): SavedGames | null {
    return this.saved && structuredClone(this.saved);
  }

  save(changes: GamesChanges): void {
    const saved: SavedGames = this.saved ?? {
      nextMatchId: 0,
      nextPlayerId: 0,
      players: [],
      matches: [],
      unrecorded: [],
    };
    const { players, matches, forgotten, unrecorded, ...counters } = structuredClone(changes);
    const playersById = new Map(saved.players.map((player) => [player.id, player]));
    for (const player of players) playersById.set(player.id, player);
    const matchesById = new Map(saved.matches.map((match) => [match.id, match]));
    for (const match of matches) matchesById.set(match.id, match);
    for (const matchId of forgotten) matchesById.delete(matchId);
    this.saved = {
      ...counters,
      players: [...playersById.values()].sort((left, right) => left.id - right.id),
      matches: [...matchesById.values()].sort((left, right) => left.id - right.id),
      unrecorded,
    };
  }
}

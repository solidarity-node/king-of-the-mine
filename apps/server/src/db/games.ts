// The matches on Postgres. The referee keeps its
// matches in memory and saves them all at once (Games.flush); this store
// writes only what changed since: new or changed players, the matches whose
// state changed, the list of results still to record, and the counters.

import type { GameStore, SavedGames, SavedMatch } from "../game/games.ts";
import type { Sql, Writer } from "./pg.ts";

function statusOf(m: SavedMatch): "settled" | "cancelled" | "open" {
  if (m.settled) return "settled";
  if (m.cancelled) return "cancelled";
  return "open";
}

/** A save, written out at once: Games changes its matches right after it saves. */
interface Snapshot {
  players: Array<{ id: number; address: string; name: string; bot: boolean; json: string }>;
  matches: Array<{ id: number; status: string; createdAt: number; json: string }>;
  unrecorded: number[];
  unrecordedJson: string;
  counters: { nextMatchId: number; nextPlayerId: number };
}

export class PgGameStore implements GameStore {
  /** The last save, waiting to be written. */
  private latest: Snapshot | null = null;
  /** What the tables hold, as far as this server knows. */
  private players = new Map<number, string>();
  private matches = new Map<number, string>();
  private unrecorded = "[]";
  private counters = { nextMatchId: 0, nextPlayerId: 0 };
  private loaded: SavedGames | null = null;

  constructor(private readonly writer: Writer) {}

  /** Reads the tables, once, at start. */
  async read(sql: Sql) {
    const players = (await sql.query("SELECT id, address, name, bot FROM game_players ORDER BY id"))
      .rows as SavedGames["players"];
    const matches = (await sql.query<{ state: SavedMatch }>("SELECT state FROM matches ORDER BY id")).rows.map(
      (r) => r.state,
    );
    const unrecorded = (
      await sql.query<{ match_id: number }>("SELECT match_id FROM unrecorded_matches ORDER BY position")
    ).rows.map((r) => r.match_id);
    const counters = new Map(
      (
        await sql.query<{ name: string; value: number }>("SELECT name, value FROM counters WHERE name LIKE 'games.%'")
      ).rows.map((r) => [r.name, r.value]),
    );
    for (const p of players) this.players.set(p.id, JSON.stringify(p));
    for (const m of matches) this.matches.set(m.id, JSON.stringify(m));
    this.unrecorded = JSON.stringify(unrecorded);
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

  save(saved: SavedGames): void {
    this.latest = {
      players: saved.players.map((p) => ({ ...p, json: JSON.stringify(p) })),
      matches: saved.matches.map((m) => ({
        id: m.id,
        status: statusOf(m),
        createdAt: m.createdAt,
        json: JSON.stringify(m),
      })),
      unrecorded: [...saved.unrecorded],
      unrecordedJson: JSON.stringify(saved.unrecorded),
      counters: { nextMatchId: saved.nextMatchId, nextPlayerId: saved.nextPlayerId },
    };
    this.writer.put("games", async (sql) => {
      const s = this.latest;
      if (!s) return;
      const players = new Map<number, string>();
      const matches = new Map<number, string>();
      for (const p of s.players) {
        players.set(p.id, p.json);
        if (this.players.get(p.id) === p.json) continue;
        await sql.query(
          "INSERT INTO game_players (id, address, name, bot) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET address = EXCLUDED.address, name = EXCLUDED.name, bot = EXCLUDED.bot",
          [p.id, p.address, p.name, p.bot],
        );
      }
      for (const m of s.matches) {
        matches.set(m.id, m.json);
        if (this.matches.get(m.id) === m.json) continue;
        await sql.query(
          "INSERT INTO matches (id, status, created_at, state) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, state = EXCLUDED.state",
          [m.id, m.status, m.createdAt, m.json],
        );
      }
      for (const id of this.matches.keys())
        if (!matches.has(id)) await sql.query("DELETE FROM matches WHERE id = $1", [id]);
      if (s.unrecordedJson !== this.unrecorded) {
        await sql.query("DELETE FROM unrecorded_matches");
        for (const [i, id] of s.unrecorded.entries())
          await sql.query("INSERT INTO unrecorded_matches (match_id, position) VALUES ($1, $2)", [id, i]);
      }
      for (const name of ["nextMatchId", "nextPlayerId"] as const) {
        if (s.counters[name] === this.counters[name]) continue;
        await sql.query(
          "INSERT INTO counters (name, value) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value",
          [`games.${name}`, s.counters[name]],
        );
      }
      return () => {
        this.players = players;
        this.matches = matches;
        this.unrecorded = s.unrecordedJson;
        this.counters = s.counters;
      };
    });
  }
}

/** The matches kept in memory, copied in and out as Postgres would: for the tests. */
export class MemoryGameStore implements GameStore {
  private saved: SavedGames | null = null;

  load(): SavedGames | null {
    return this.saved && structuredClone(this.saved);
  }

  save(saved: SavedGames): void {
    this.saved = structuredClone(saved);
  }
}

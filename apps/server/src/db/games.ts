// The matches on Postgres. The referee keeps its
// matches in memory and saves them all at once (Games.flush); this store
// writes only what changed since: new or changed players, the matches whose
// state changed, the list of results still to record, and the counters.

import type { GameStore } from "../game/games.ts";
import type { Sql, Writer } from "./pg.ts";

interface Saved {
  nextMatchId: number;
  nextPlayerId: number;
  players: Array<{ id: number; address: string; name: string; bot: boolean }>;
  matches: Array<{ id: number; createdAt: number; settled: boolean; cancelled: boolean } & Record<string, unknown>>;
  unrecorded: number[];
}

function statusOf(m: Saved["matches"][number]): "settled" | "cancelled" | "open" {
  if (m.settled) return "settled";
  if (m.cancelled) return "cancelled";
  return "open";
}

export class PgGameStore implements GameStore {
  /** The last save, waiting to be written. */
  private latest: Saved | null = null;
  /** What the tables hold, as far as this server knows. */
  private players = new Map<number, string>();
  private matches = new Map<number, string>();
  private unrecorded = "[]";
  private counters = { nextMatchId: 0, nextPlayerId: 0 };
  private loaded: Saved | null = null;

  constructor(private readonly writer: Writer) {}

  /** Reads the tables, once, at start. */
  async read(sql: Sql) {
    const players = (await sql.query("SELECT id, address, name, bot FROM game_players ORDER BY id"))
      .rows as Saved["players"];
    const matches = (
      await sql.query<{ state: Saved["matches"][number] }>("SELECT state FROM matches ORDER BY id")
    ).rows.map((r) => r.state);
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

  load(): string | null {
    return this.loaded ? JSON.stringify(this.loaded) : null;
  }

  save(json: string): void {
    this.latest = JSON.parse(json) as Saved;
    this.writer.put("games", async (sql) => {
      const s = this.latest;
      if (!s) return;
      const players = new Map<number, string>();
      const matches = new Map<number, string>();
      for (const p of s.players) {
        const j = JSON.stringify(p);
        players.set(p.id, j);
        if (this.players.get(p.id) === j) continue;
        await sql.query(
          "INSERT INTO game_players (id, address, name, bot) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET address = EXCLUDED.address, name = EXCLUDED.name, bot = EXCLUDED.bot",
          [p.id, p.address, p.name, p.bot],
        );
      }
      for (const m of s.matches) {
        const j = JSON.stringify(m);
        matches.set(m.id, j);
        if (this.matches.get(m.id) === j) continue;
        await sql.query(
          "INSERT INTO matches (id, status, created_at, state) VALUES ($1, $2, $3, $4) ON CONFLICT (id) DO UPDATE SET status = EXCLUDED.status, state = EXCLUDED.state",
          [m.id, statusOf(m), m.createdAt, j],
        );
      }
      for (const id of this.matches.keys())
        if (!matches.has(id)) await sql.query("DELETE FROM matches WHERE id = $1", [id]);
      const unrecorded = JSON.stringify(s.unrecorded);
      if (unrecorded !== this.unrecorded) {
        await sql.query("DELETE FROM unrecorded_matches");
        for (const [i, id] of s.unrecorded.entries())
          await sql.query("INSERT INTO unrecorded_matches (match_id, position) VALUES ($1, $2)", [id, i]);
      }
      for (const name of ["nextMatchId", "nextPlayerId"] as const) {
        if (s[name] === this.counters[name]) continue;
        await sql.query(
          "INSERT INTO counters (name, value) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET value = EXCLUDED.value",
          [`games.${name}`, s[name]],
        );
      }
      const counters = { nextMatchId: s.nextMatchId, nextPlayerId: s.nextPlayerId };
      return () => {
        this.players = players;
        this.matches = matches;
        this.unrecorded = unrecorded;
        this.counters = counters;
      };
    });
  }
}

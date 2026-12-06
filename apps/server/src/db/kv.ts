// The server's stores on Postgres tables. The
// server's modules read and write their data by key, as JSON (accounts,
// sessions, challenges, the story's stars, the shop...); each kind of key
// has its own table here, with real columns, and this file translates
// between the two. Secrets have no table: the bots' keys stay in the data
// folder (fileStorage.ts), and a key with no table is refused. Everything is
// read into memory at start; a change is written to its table in the
// background (Writer), and only what changed.

import type { KeyValueStorage } from "@kingofthemine/core";
import type pg from "pg";
import type { Sql, Writer } from "./pg.ts";

type Row = Record<string, unknown>;

interface Table {
  /** The keys this table holds; the groups of the match are the row's key. */
  key: RegExp;
  /** Every row, as the key and value the modules use. */
  load(sql: Sql): Promise<Array<[string, string]>>;
  /** Writes a key's value, or removes it (null), knowing what the table held before. */
  write(sql: pg.PoolClient, m: RegExpMatchArray, value: string | null, before: string | null): Promise<void>;
}

/** INSERT … ON CONFLICT (keys) DO UPDATE: writes one row. */
function upsert(sql: pg.PoolClient, table: string, keys: string[], row: Row) {
  const cols = Object.keys(row);
  const set = cols.filter((c) => !keys.includes(c)).map((c) => `${c} = EXCLUDED.${c}`);
  const text = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT (${keys.join(", ")}) ${set.length ? `DO UPDATE SET ${set.join(", ")}` : "DO NOTHING"}`;
  return sql.query(
    text,
    cols.map((c) => row[c]),
  );
}

/** A table with one row per key: `name/{id}` ↔ a row whose key column is the id. */
function rows<T>(opts: {
  prefix: string;
  table: string;
  id: string;
  /** The id as a number (a chain player's), or text. */
  numeric?: boolean;
  /** The value (as the modules keep it) → the row's other columns. */
  toRow: (value: T) => Row;
  fromRow: (row: Row) => T;
  /** Values kept as plain text, not JSON. */
  plain?: boolean;
}): Table {
  const parse = (v: string) => (opts.plain ? v : JSON.parse(v)) as T;
  const show = (v: T) => (opts.plain ? String(v) : JSON.stringify(v));
  const keyOf = (m: RegExpMatchArray) => (opts.numeric ? Number(m[1]) : m[1]);
  return {
    key: new RegExp(`^${opts.prefix}/(${opts.numeric ? "\\d+" : ".+"})$`),
    async load(sql) {
      const { rows } = await sql.query<Row>(`SELECT * FROM ${opts.table}`);
      return rows.map((r) => [`${opts.prefix}/${String(r[opts.id])}`, show(opts.fromRow(r))]);
    },
    async write(sql, m, value) {
      if (value === null) await sql.query(`DELETE FROM ${opts.table} WHERE ${opts.id} = $1`, [keyOf(m)]);
      else await upsert(sql, opts.table, [opts.id], { [opts.id]: keyOf(m), ...opts.toRow(parse(value)) });
    },
  };
}

/** A key whose value is a set of entries, each a row: only the entries that changed are written. */
function entries<V>(opts: {
  key: RegExp;
  table: string;
  /** The key columns: the owner's (from the key, if any), then the entry's. */
  owner?: { column: string; numeric?: boolean };
  entry: { column: string; numeric?: boolean };
  value: string;
  /** The value ↔ its entries. */
  split: (value: string) => Map<string, V>;
  join: (entries: Map<string, V>) => string;
  keyOf: (owner: string) => string;
}): Table {
  const conv = (v: string, numeric?: boolean) => (numeric ? Number(v) : v);
  return {
    key: opts.key,
    async load(sql) {
      const cols = [opts.owner?.column, opts.entry.column].filter(Boolean).join(", ");
      const { rows } = await sql.query<Row>(`SELECT * FROM ${opts.table} ORDER BY ${cols}`);
      const byOwner = new Map<string, Map<string, V>>();
      for (const row of rows) {
        const owner = opts.owner ? String(row[opts.owner.column]) : "";
        let entries = byOwner.get(owner);
        if (!entries) {
          entries = new Map();
          byOwner.set(owner, entries);
        }
        entries.set(String(row[opts.entry.column]), row[opts.value] as V);
      }
      return [...byOwner].map(([owner, entries]) => [opts.keyOf(owner), opts.join(entries)]);
    },
    async write(sql, m, value, before) {
      const now = value === null ? new Map<string, V>() : opts.split(value);
      const was = before === null ? new Map<string, V>() : opts.split(before);
      const ownerCols = opts.owner ? { [opts.owner.column]: conv(m[1]!, opts.owner.numeric) } : {};
      const keys = [...(opts.owner ? [opts.owner.column] : []), opts.entry.column];
      for (const [k, v] of now) {
        if (was.get(k) === v) continue;
        await upsert(sql, opts.table, keys, {
          ...ownerCols,
          [opts.entry.column]: conv(k, opts.entry.numeric),
          [opts.value]: v,
        });
      }
      for (const k of was.keys()) {
        if (now.has(k)) continue;
        const where = keys.map((c, i) => `${c} = $${i + 1}`).join(" AND ");
        await sql.query(`DELETE FROM ${opts.table} WHERE ${where}`, [
          ...Object.values(ownerCols),
          conv(k, opts.entry.numeric),
        ]);
      }
    },
  };
}

const nums = (a: unknown) => ((a as unknown[]) ?? []).map(Number);

/** The challenges of a player (challenges.ts, PlayerState), column by column. */
interface ChallengeRow {
  nuggets: number;
  day: number;
  daily: number[];
  dailyIds?: string[];
  chestOpened: boolean;
  streak: number;
  streakDay: number;
  bestStreak: number;
  counts: number[];
  tiers: number[];
  tierAt: number[];
  owned: string[];
  frame: string;
  title: string;
  reports: unknown[];
}

/** The shop of a player (shop.ts, PlayerShop), without its payments. */
interface ShopRow {
  premium: string[];
  owned: string[];
  wearing: Record<string, string>;
  /** A payment's number, or for an older payment its fingerprint. */
  payments: Array<{ at: number; item: string; id: string; n?: number; hash?: string }>;
}

/** Payments kept in a player's JSON: the last 50, as shop.ts keeps them. The table keeps them all, for support. */
const paymentsShown = 50;

const tables: Table[] = [
  rows<{ address: string; expires: number }>({
    prefix: "session",
    table: "sessions",
    id: "token",
    toRow: (v) => ({ address: v.address, expires: v.expires }),
    fromRow: (r) => ({ address: r.address as string, expires: r.expires as number }),
  }),
  rows<Record<string, unknown>>({
    prefix: "profile",
    table: "profiles",
    id: "address",
    // The realm's ProfileJSON names the player on chain too.
    toRow: (v) => ({
      player_id: v.playerId ?? null,
      xp: v.xp,
      level: v.level,
      level_xp: v.levelXp,
      next_level_xp: v.nextLevelXp,
      title: v.title,
      frame: v.frame,
    }),
    fromRow: (r) => ({
      ...(r.player_id === null ? {} : { playerId: r.player_id }),
      xp: r.xp,
      level: r.level,
      levelXp: r.level_xp,
      nextLevelXp: r.next_level_xp,
      title: r.title,
      frame: r.frame,
    }),
  }),
  rows<{ xp: number; winDay: number }>({
    prefix: "xp",
    table: "experience",
    id: "home",
    toRow: (v) => ({ xp: v.xp, win_day: v.winDay }),
    fromRow: (r) => ({ xp: r.xp as number, winDay: r.win_day as number }),
  }),
  entries<number>({
    key: /^bots\.levels$/,
    table: "bot_levels",
    entry: { column: "match_id", numeric: true },
    value: "level",
    split: (v) => new Map(Object.entries(JSON.parse(v) as Record<string, number>)),
    join: (e) => JSON.stringify(Object.fromEntries(e)),
    keyOf: () => "bots.levels",
  }),
  rows<{ email: string; from: string; expires: number }>({
    prefix: "signin",
    table: "signin_links",
    id: "token_hash",
    toRow: (v) => ({ email: v.email, from_address: v.from, expires: v.expires }),
    fromRow: (r) => ({ email: r.email as string, from: r.from_address as string, expires: r.expires as number }),
  }),
  rows<{ chainPlayerId: number; chainAddress?: string; home?: string; createdAt: number }>({
    prefix: "account",
    table: "accounts",
    id: "email",
    toRow: (v) => ({
      chain_player_id: v.chainPlayerId,
      chain_address: v.chainAddress ?? "",
      home: v.home ?? null,
      created_at: v.createdAt,
    }),
    fromRow: (r) => ({
      chainPlayerId: r.chain_player_id as number,
      chainAddress: r.chain_address as string,
      ...(r.home === null ? {} : { home: r.home as string }),
      createdAt: r.created_at as number,
    }),
  }),
  rows<string>({
    prefix: "key",
    table: "account_keys",
    id: "address",
    plain: true,
    toRow: (email) => ({ email }),
    fromRow: (r) => r.email as string,
  }),
  rows<string>({
    prefix: "player-email",
    table: "player_emails",
    id: "player_id",
    numeric: true,
    plain: true,
    toRow: (email) => ({ email }),
    fromRow: (r) => r.email as string,
  }),
  rows<string>({
    prefix: "guest-email",
    table: "guest_emails",
    id: "address",
    plain: true,
    toRow: (email) => ({ email }),
    fromRow: (r) => r.email as string,
  }),
  rows<string>({
    prefix: "home",
    table: "homes",
    id: "address",
    plain: true,
    toRow: (home) => ({ home }),
    fromRow: (r) => r.home as string,
  }),
  rows<string>({
    prefix: "player-home",
    table: "player_homes",
    id: "player_id",
    numeric: true,
    plain: true,
    toRow: (home) => ({ home }),
    fromRow: (r) => r.home as string,
  }),
  rows<ChallengeRow>({
    prefix: "challenges",
    table: "challenge_players",
    id: "home",
    toRow: (v) => ({
      nuggets: v.nuggets,
      day: v.day,
      daily: v.daily,
      daily_ids: v.dailyIds ?? null,
      chest_opened: v.chestOpened,
      streak: v.streak,
      streak_day: v.streakDay,
      best_streak: v.bestStreak,
      counts: v.counts,
      tiers: v.tiers,
      tier_at: v.tierAt,
      owned: v.owned,
      frame: v.frame,
      title: v.title,
      reports: JSON.stringify(v.reports),
    }),
    fromRow: (r) => ({
      nuggets: r.nuggets as number,
      day: r.day as number,
      daily: nums(r.daily),
      ...(r.daily_ids === null ? {} : { dailyIds: r.daily_ids as string[] }),
      chestOpened: r.chest_opened as boolean,
      streak: r.streak as number,
      streakDay: r.streak_day as number,
      bestStreak: r.best_streak as number,
      counts: nums(r.counts),
      tiers: nums(r.tiers),
      tierAt: nums(r.tier_at),
      owned: r.owned as string[],
      frame: r.frame as string,
      title: r.title as string,
      reports: r.reports as unknown[],
    }),
  }),
  rows<string>({
    prefix: "chain-player",
    table: "chain_players",
    id: "player_id",
    numeric: true,
    plain: true,
    toRow: (address) => ({ address }),
    fromRow: (r) => r.address as string,
  }),
  entries<number>({
    key: /^campaign\/(.+)$/,
    table: "campaign_stars",
    owner: { column: "home" },
    entry: { column: "level", numeric: true },
    value: "stars",
    split: (v) =>
      new Map(
        (JSON.parse(v) as number[]).map((s, i) => [String(i + 1), s] as [string, number]).filter(([, s]) => s > 0),
      ),
    join: (e) => {
      const best: number[] = [];
      for (const [level, stars] of e) {
        while (best.length < Number(level)) best.push(0);
        best[Number(level) - 1] = stars;
      }
      return JSON.stringify(best);
    },
    keyOf: (home) => `campaign/${home}`,
  }),
  {
    key: /^shop\/lastPayment$/,
    async load(sql) {
      const { rows } = await sql.query<Row>("SELECT value FROM counters WHERE name = 'shop.lastPayment'");
      return rows.map((r) => ["shop/lastPayment", String(r.value)]);
    },
    async write(sql, _m, value) {
      if (value === null) await sql.query("DELETE FROM counters WHERE name = 'shop.lastPayment'");
      else await upsert(sql, "counters", ["name"], { name: "shop.lastPayment", value: Number(value) });
    },
  },
  {
    // A player's home is an address; other shop/ keys of former versions (a secret) are not kept.
    key: /^shop\/(g1[0-9a-z]+)$/,
    async load(sql) {
      const players = (await sql.query<Row>("SELECT * FROM shop_players")).rows;
      const paid = (await sql.query<Row>("SELECT * FROM shop_payments ORDER BY at, payment_id")).rows;
      const byHome = new Map<string, ShopRow["payments"]>();
      for (const p of paid) {
        const list = byHome.get(p.home as string) ?? [];
        list.push({
          at: p.at as number,
          item: p.item as string,
          id: p.payment_id as string,
          ...(p.n === null ? {} : { n: p.n as number }),
          ...(p.hash === null ? {} : { hash: p.hash as string }),
        });
        byHome.set(p.home as string, list);
      }
      return players.map((r) => {
        const v: ShopRow = {
          premium: r.premium as string[],
          owned: r.owned as string[],
          wearing: r.wearing as Record<string, string>,
          payments: (byHome.get(r.home as string) ?? []).slice(-paymentsShown),
        };
        return [`shop/${String(r.home)}`, JSON.stringify(v)];
      });
    },
    async write(sql, m, value) {
      const home = m[1]!;
      if (value === null) {
        await sql.query("DELETE FROM shop_players WHERE home = $1", [home]);
        return;
      }
      const v = JSON.parse(value) as ShopRow;
      await upsert(sql, "shop_players", ["home"], {
        home,
        premium: v.premium,
        owned: v.owned,
        wearing: JSON.stringify(v.wearing),
      });
      // Payments are only ever added: the table keeps them all.
      for (const p of v.payments)
        await upsert(sql, "shop_payments", ["payment_id"], {
          payment_id: p.id,
          n: p.n ?? null,
          hash: p.hash ?? null,
          home,
          item: p.item,
          at: p.at,
        });
    },
  },
  {
    // A player's friends and requests (friends.ts), one row per link; only the links that changed are written.
    key: /^friends\/(\d+)$/,
    async load(sql) {
      const { rows } = await sql.query<Row>(
        "SELECT player_id, friend_id, state, since FROM friends ORDER BY player_id, friend_id",
      );
      const byPlayer = new Map<number, Record<string, { state: string; since: number }>>();
      for (const r of rows) {
        const links = byPlayer.get(r.player_id as number) ?? {};
        links[String(r.friend_id)] = { state: r.state as string, since: Number(r.since) };
        byPlayer.set(r.player_id as number, links);
      }
      return [...byPlayer].map(([id, links]) => [`friends/${id}`, JSON.stringify(links)]);
    },
    async write(sql, m, value, before) {
      const id = Number(m[1]);
      const now = (value === null ? {} : JSON.parse(value)) as Record<string, { state: string; since: number }>;
      const was = (before === null ? {} : JSON.parse(before)) as Record<string, { state: string; since: number }>;
      for (const [friend, l] of Object.entries(now)) {
        if (JSON.stringify(was[friend]) === JSON.stringify(l)) continue;
        await upsert(sql, "friends", ["player_id", "friend_id"], {
          player_id: id,
          friend_id: Number(friend),
          state: l.state,
          since: l.since,
        });
      }
      for (const friend of Object.keys(was)) {
        if (!(friend in now))
          await sql.query("DELETE FROM friends WHERE player_id = $1 AND friend_id = $2", [id, Number(friend)]);
      }
    },
  },
  entries<number>({
    key: /^clicks\/(\d+)$/,
    table: "match_clicks",
    owner: { column: "match_id", numeric: true },
    entry: { column: "address" },
    value: "clicks",
    split: (v) => new Map(Object.entries(JSON.parse(v) as Record<string, number>)),
    join: (e) => JSON.stringify(Object.fromEntries(e)),
    keyOf: (matchId) => `clicks/${matchId}`,
  }),
];

/**
 * The server's key-value stores, kept in Postgres tables. Reads come from
 * memory; each change is written in the background, by `writer`. A key with
 * no table is refused, so that nothing is kept that a restart would lose.
 */
export class PgKeyValue implements KeyValueStorage {
  private values = new Map<string, string>();
  /** What the tables hold, as far as this server knows: the values last written or read. */
  private written = new Map<string, string>();

  constructor(private readonly writer: Writer) {}

  /** Reads every table, once, at start. */
  async load(sql: Sql) {
    for (const t of tables) {
      for (const [k, v] of await t.load(sql)) {
        this.values.set(k, v);
        this.written.set(k, v);
      }
    }
  }

  get(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  set(key: string, value: string): void {
    this.values.set(key, value);
    this.save(key);
  }

  remove(key: string): void {
    this.values.delete(key);
    this.save(key);
  }

  /** Every key, for the import of the former JSON files. */
  keys(): string[] {
    return [...this.values.keys()];
  }

  /** Whether a table keeps this kind of key. */
  keeps(key: string): boolean {
    return tables.some((t) => t.key.test(key));
  }

  private save(key: string) {
    const t = tables.find((x) => x.key.test(key));
    if (!t) throw new Error(`no table keeps "${key.split("/")[0]}"`);
    const m = key.match(t.key)!;
    this.writer.put(`kv:${key}`, async (sql) => {
      const now = this.values.get(key) ?? null;
      const before = this.written.get(key) ?? null;
      if (now === before) return;
      await t.write(sql, m, now, before);
      return () => {
        if (now === null) this.written.delete(key);
        else this.written.set(key, now);
      };
    });
  }
}

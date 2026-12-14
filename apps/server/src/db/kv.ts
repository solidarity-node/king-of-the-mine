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
import {
  arrayOf,
  type Check,
  isBoolean,
  isNumber,
  isObject,
  isString,
  nullable,
  objectOf,
  optional,
  parseJson,
  recordOf,
  ShapeError,
} from "../shape.ts";
import type { Sql, Writer } from "./pg.ts";

type Row = Record<string, unknown>;

interface Table {
  /** The keys this table holds; the groups of the match are the row's key. */
  key: RegExp;
  /** Every row, as the key and value the modules use. */
  load(sql: Sql): Promise<Array<[string, string]>>;
  /** Writes a key's value, or removes it (null), knowing what the table held before. */
  write(sql: pg.PoolClient, groups: RegExpMatchArray, value: string | null, before: string | null): Promise<void>;
}

/** INSERT … ON CONFLICT (keys) DO UPDATE: writes one row. */
function upsert(sql: pg.PoolClient, table: string, keys: string[], row: Row) {
  const cols = Object.keys(row);
  const set = cols.filter((column) => !keys.includes(column)).map((column) => `${column} = EXCLUDED.${column}`);
  const text = `INSERT INTO ${table} (${cols.join(", ")}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(", ")}) ON CONFLICT (${keys.join(", ")}) ${set.length ? `DO UPDATE SET ${set.join(", ")}` : "DO NOTHING"}`;
  return sql.query(
    text,
    cols.map((column) => row[column]),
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
  /** The shape of the value a module writes: anything else is refused before it reaches the table. */
  check: Check<T>;
  /** Values kept as plain text, not JSON. */
  plain?: boolean;
}): Table {
  const parse = (text: string): T => {
    if (!opts.plain) return parseJson(text, opts.check, opts.prefix);
    if (!opts.check(text)) throw new ShapeError(`${opts.prefix} is not as expected`);
    return text;
  };
  const show = (value: T) => (opts.plain ? String(value) : JSON.stringify(value));
  const keyOf = (groups: RegExpMatchArray) => (opts.numeric ? Number(groups[1]) : groups[1]);
  return {
    key: new RegExp(`^${opts.prefix}/(${opts.numeric ? "\\d+" : ".+"})$`),
    async load(sql) {
      const { rows } = await sql.query<Row>(`SELECT * FROM ${opts.table}`);
      return rows.map((row) => [`${opts.prefix}/${String(row[opts.id])}`, show(opts.fromRow(row))]);
    },
    async write(sql, groups, value) {
      if (value === null) await sql.query(`DELETE FROM ${opts.table} WHERE ${opts.id} = $1`, [keyOf(groups)]);
      else await upsert(sql, opts.table, [opts.id], { [opts.id]: keyOf(groups), ...opts.toRow(parse(value)) });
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
  const conv = (text: string, numeric?: boolean) => (numeric ? Number(text) : text);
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
    async write(sql, groups, value, before) {
      const now = value === null ? new Map<string, V>() : opts.split(value);
      const was = before === null ? new Map<string, V>() : opts.split(before);
      const ownerCols = opts.owner ? { [opts.owner.column]: conv(groups[1]!, opts.owner.numeric) } : {};
      const keys = [...(opts.owner ? [opts.owner.column] : []), opts.entry.column];
      for (const [entryKey, entryValue] of now) {
        if (was.get(entryKey) === entryValue) continue;
        await upsert(sql, opts.table, keys, {
          ...ownerCols,
          [opts.entry.column]: conv(entryKey, opts.entry.numeric),
          [opts.value]: entryValue,
        });
      }
      for (const entryKey of was.keys()) {
        if (now.has(entryKey)) continue;
        const where = keys.map((column, i) => `${column} = $${i + 1}`).join(" AND ");
        await sql.query(`DELETE FROM ${opts.table} WHERE ${where}`, [
          ...Object.values(ownerCols),
          conv(entryKey, opts.entry.numeric),
        ]);
      }
    },
  };
}

const nums = (list: unknown) => ((list as unknown[]) ?? []).map(Number);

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
  /**
   * The demo payments: the pack of diamonds (for a payment older than the
   * diamonds, the item bought), and the payment's number, or for an older
   * payment its fingerprint. The table's column `item` keeps the pack.
   */
  payments: Array<{ at: number; pack: string; id: string; n?: number; hash?: string }>;
}

const isChallengeRow: Check<ChallengeRow> = objectOf({
  nuggets: isNumber,
  day: isNumber,
  daily: arrayOf(isNumber),
  dailyIds: optional(arrayOf(isString)),
  chestOpened: isBoolean,
  streak: isNumber,
  streakDay: isNumber,
  bestStreak: isNumber,
  counts: arrayOf(isNumber),
  tiers: arrayOf(isNumber),
  tierAt: arrayOf(isNumber),
  owned: arrayOf(isString),
  frame: isString,
  title: isString,
  reports: arrayOf(isObject),
});

const isShopRow: Check<ShopRow> = objectOf({
  premium: arrayOf(isString),
  owned: arrayOf(isString),
  wearing: recordOf(isString),
  payments: arrayOf(
    objectOf({ at: isNumber, pack: isString, id: isString, n: optional(isNumber), hash: optional(isString) }),
  ),
});

/** A player's friends and requests, by the friend's player id (friends.ts). */
const isLinks = recordOf(objectOf({ state: isString, since: isNumber }));

/** Payments kept in a player's JSON: the last 50, as shop.ts keeps them. The table keeps them all, for support. */
const paymentsShown = 50;

/** A support ticket (support.ts, Ticket), column by column. */
interface SupportTicketRow {
  n: number;
  at: number;
  topic: string;
  message: string;
  address: string;
  playerId: number | null;
  email: string | null;
  matchId: number | null;
  payment: string | null;
}

const isSupportTicketRow: Check<SupportTicketRow> = objectOf({
  n: isNumber,
  at: isNumber,
  topic: isString,
  message: isString,
  address: isString,
  playerId: nullable(isNumber),
  email: nullable(isString),
  matchId: nullable(isNumber),
  payment: nullable(isString),
});

/** Tickets kept in a player's JSON: the last 20, as support.ts keeps them. The table keeps them all. */
const ticketsKept = 20;

const tables: Table[] = [
  rows<{ address: string; expires: number }>({
    prefix: "session",
    table: "sessions",
    id: "token",
    check: objectOf({ address: isString, expires: isNumber }),
    toRow: (value) => ({ address: value.address, expires: value.expires }),
    fromRow: (row) => ({ address: row.address as string, expires: row.expires as number }),
  }),
  rows<Record<string, unknown>>({
    prefix: "profile",
    table: "profiles",
    id: "address",
    check: isObject,
    // The realm's ProfileJSON names the player on chain too.
    toRow: (value) => ({
      player_id: value.playerId ?? null,
      xp: value.xp,
      level: value.level,
      level_xp: value.levelXp,
      next_level_xp: value.nextLevelXp,
      title: value.title,
      frame: value.frame,
    }),
    fromRow: (row) => ({
      ...(row.player_id === null ? {} : { playerId: row.player_id }),
      xp: row.xp,
      level: row.level,
      levelXp: row.level_xp,
      nextLevelXp: row.next_level_xp,
      title: row.title,
      frame: row.frame,
    }),
  }),
  rows<{ xp: number; winDay: number }>({
    prefix: "xp",
    table: "experience",
    id: "home",
    check: objectOf({ xp: isNumber, winDay: isNumber }),
    toRow: (value) => ({ xp: value.xp, win_day: value.winDay }),
    fromRow: (row) => ({ xp: row.xp as number, winDay: row.win_day as number }),
  }),
  entries<number>({
    key: /^bots\.levels$/,
    table: "bot_levels",
    entry: { column: "match_id", numeric: true },
    value: "level",
    split: (text) => new Map(Object.entries(parseJson(text, recordOf(isNumber), "bots.levels"))),
    join: (byKey) => JSON.stringify(Object.fromEntries(byKey)),
    keyOf: () => "bots.levels",
  }),
  rows<{ email: string; from: string; expires: number }>({
    prefix: "signin",
    table: "signin_links",
    id: "token_hash",
    check: objectOf({ email: isString, from: isString, expires: isNumber }),
    toRow: (value) => ({ email: value.email, from_address: value.from, expires: value.expires }),
    fromRow: (row) => ({
      email: row.email as string,
      from: row.from_address as string,
      expires: row.expires as number,
    }),
  }),
  rows<{ chainPlayerId: number; chainAddress?: string; home?: string; createdAt: number }>({
    prefix: "account",
    table: "accounts",
    id: "email",
    check: objectOf({
      chainPlayerId: isNumber,
      chainAddress: optional(isString),
      home: optional(isString),
      createdAt: isNumber,
    }),
    toRow: (value) => ({
      chain_player_id: value.chainPlayerId,
      chain_address: value.chainAddress ?? "",
      home: value.home ?? null,
      created_at: value.createdAt,
    }),
    fromRow: (row) => ({
      chainPlayerId: row.chain_player_id as number,
      chainAddress: row.chain_address as string,
      ...(row.home === null ? {} : { home: row.home as string }),
      createdAt: row.created_at as number,
    }),
  }),
  rows<string>({
    prefix: "key",
    table: "account_keys",
    id: "address",
    plain: true,
    check: isString,
    toRow: (email) => ({ email }),
    fromRow: (row) => row.email as string,
  }),
  rows<string>({
    prefix: "player-email",
    table: "player_emails",
    id: "player_id",
    numeric: true,
    plain: true,
    check: isString,
    toRow: (email) => ({ email }),
    fromRow: (row) => row.email as string,
  }),
  rows<string>({
    prefix: "guest-email",
    table: "guest_emails",
    id: "address",
    plain: true,
    check: isString,
    toRow: (email) => ({ email }),
    fromRow: (row) => row.email as string,
  }),
  rows<{ home: string; createdAt: number }>({
    prefix: "wallet",
    table: "wallets",
    id: "address",
    check: objectOf({ home: isString, createdAt: isNumber }),
    toRow: (value) => ({ home: value.home, created_at: value.createdAt }),
    fromRow: (row) => ({ home: row.home as string, createdAt: row.created_at as number }),
  }),
  rows<string>({
    prefix: "wallet-key",
    table: "wallet_keys",
    id: "address",
    plain: true,
    check: isString,
    toRow: (wallet) => ({ wallet }),
    fromRow: (row) => row.wallet as string,
  }),
  rows<string>({
    prefix: "guest-wallet",
    table: "guest_wallets",
    id: "address",
    plain: true,
    check: isString,
    toRow: (wallet) => ({ wallet }),
    fromRow: (row) => row.wallet as string,
  }),
  rows<string>({
    prefix: "home",
    table: "homes",
    id: "address",
    plain: true,
    check: isString,
    toRow: (home) => ({ home }),
    fromRow: (row) => row.home as string,
  }),
  rows<string>({
    prefix: "player-home",
    table: "player_homes",
    id: "player_id",
    numeric: true,
    plain: true,
    check: isString,
    toRow: (home) => ({ home }),
    fromRow: (row) => row.home as string,
  }),
  rows<ChallengeRow>({
    prefix: "challenges",
    table: "challenge_players",
    id: "home",
    check: isChallengeRow,
    toRow: (value) => ({
      nuggets: value.nuggets,
      day: value.day,
      daily: value.daily,
      daily_ids: value.dailyIds ?? null,
      chest_opened: value.chestOpened,
      streak: value.streak,
      streak_day: value.streakDay,
      best_streak: value.bestStreak,
      counts: value.counts,
      tiers: value.tiers,
      tier_at: value.tierAt,
      owned: value.owned,
      frame: value.frame,
      title: value.title,
      reports: JSON.stringify(value.reports),
    }),
    fromRow: (row) => ({
      nuggets: row.nuggets as number,
      day: row.day as number,
      daily: nums(row.daily),
      ...(row.daily_ids === null ? {} : { dailyIds: row.daily_ids as string[] }),
      chestOpened: row.chest_opened as boolean,
      streak: row.streak as number,
      streakDay: row.streak_day as number,
      bestStreak: row.best_streak as number,
      counts: nums(row.counts),
      tiers: nums(row.tiers),
      tierAt: nums(row.tier_at),
      owned: row.owned as string[],
      frame: row.frame as string,
      title: row.title as string,
      reports: row.reports as unknown[],
    }),
  }),
  rows<string>({
    prefix: "chain-player",
    table: "chain_players",
    id: "player_id",
    numeric: true,
    plain: true,
    check: isString,
    toRow: (address) => ({ address }),
    fromRow: (row) => row.address as string,
  }),
  entries<number>({
    key: /^campaign\/(.+)$/,
    table: "campaign_stars",
    owner: { column: "home" },
    entry: { column: "level", numeric: true },
    value: "stars",
    split: (text) =>
      new Map(
        parseJson(text, arrayOf(isNumber), "campaign stars")
          .map((stars, i) => [String(i + 1), stars] as [string, number])
          .filter(([, stars]) => stars > 0),
      ),
    join: (byKey) => {
      const best: number[] = [];
      for (const [level, stars] of byKey) {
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
      return rows.map((row) => ["shop/lastPayment", String(row.value)]);
    },
    async write(sql, _groups, value) {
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
      for (const payment of paid) {
        const list = byHome.get(payment.home as string) ?? [];
        list.push({
          at: payment.at as number,
          pack: payment.item as string,
          id: payment.payment_id as string,
          ...(payment.n === null ? {} : { n: payment.n as number }),
          ...(payment.hash === null ? {} : { hash: payment.hash as string }),
        });
        byHome.set(payment.home as string, list);
      }
      return players.map((row) => {
        const shop: ShopRow = {
          premium: row.premium as string[],
          owned: row.owned as string[],
          wearing: row.wearing as Record<string, string>,
          payments: (byHome.get(row.home as string) ?? []).slice(-paymentsShown),
        };
        return [`shop/${String(row.home)}`, JSON.stringify(shop)];
      });
    },
    async write(sql, groups, value) {
      const home = groups[1]!;
      if (value === null) {
        await sql.query("DELETE FROM shop_players WHERE home = $1", [home]);
        return;
      }
      const shop = parseJson(value, isShopRow, "shop");
      await upsert(sql, "shop_players", ["home"], {
        home,
        premium: shop.premium,
        owned: shop.owned,
        wearing: JSON.stringify(shop.wearing),
      });
      // Payments are only ever added: the table keeps them all.
      for (const payment of shop.payments) {
        await upsert(sql, "shop_payments", ["payment_id"], {
          payment_id: payment.id,
          n: payment.n ?? null,
          hash: payment.hash ?? null,
          home,
          item: payment.pack,
          at: payment.at,
        });
      }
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
      for (const row of rows) {
        const links = byPlayer.get(row.player_id as number) ?? {};
        links[String(row.friend_id)] = { state: row.state as string, since: Number(row.since) };
        byPlayer.set(row.player_id as number, links);
      }
      return [...byPlayer].map(([id, links]) => [`friends/${id}`, JSON.stringify(links)]);
    },
    async write(sql, groups, value, before) {
      const id = Number(groups[1]);
      const now = value === null ? {} : parseJson(value, isLinks, "friends");
      const was = before === null ? {} : parseJson(before, isLinks, "friends");
      for (const [friend, link] of Object.entries(now)) {
        if (JSON.stringify(was[friend]) === JSON.stringify(link)) continue;
        await upsert(sql, "friends", ["player_id", "friend_id"], {
          player_id: id,
          friend_id: Number(friend),
          state: link.state,
          since: link.since,
        });
      }
      for (const friend of Object.keys(was)) {
        if (!(friend in now)) {
          await sql.query("DELETE FROM friends WHERE player_id = $1 AND friend_id = $2", [id, Number(friend)]);
        }
      }
    },
  },
  {
    key: /^support\/last$/,
    async load(sql) {
      const { rows } = await sql.query<Row>("SELECT value FROM counters WHERE name = 'support.lastTicket'");
      return rows.map((row) => ["support/last", String(row.value)]);
    },
    async write(sql, _groups, value) {
      if (value === null) await sql.query("DELETE FROM counters WHERE name = 'support.lastTicket'");
      else await upsert(sql, "counters", ["name"], { name: "support.lastTicket", value: Number(value) });
    },
  },
  {
    // A player's support tickets (support.ts), one row each, by the home of their progress.
    key: /^support\/(g1[0-9a-z]+)$/,
    async load(sql) {
      const { rows } = await sql.query<Row>("SELECT * FROM support_tickets ORDER BY n");
      const byHome = new Map<string, SupportTicketRow[]>();
      for (const row of rows) {
        const list = byHome.get(row.home as string) ?? [];
        list.push({
          n: Number(row.n),
          at: Number(row.at),
          topic: row.topic as string,
          message: row.message as string,
          address: row.address as string,
          playerId: row.player_id as number | null,
          email: row.email as string | null,
          matchId: row.match_id as number | null,
          payment: row.payment_id as string | null,
        });
        byHome.set(row.home as string, list);
      }
      return [...byHome].map(([home, list]) => [`support/${home}`, JSON.stringify(list.slice(-ticketsKept))]);
    },
    async write(sql, groups, value) {
      // Tickets are only ever added: the table keeps them all, even past the player's list.
      if (value === null) return;
      for (const ticket of parseJson(value, arrayOf(isSupportTicketRow), "support")) {
        await upsert(sql, "support_tickets", ["n"], {
          n: ticket.n,
          home: groups[1],
          address: ticket.address,
          player_id: ticket.playerId,
          topic: ticket.topic,
          message: ticket.message,
          email: ticket.email,
          match_id: ticket.matchId,
          payment_id: ticket.payment,
          at: ticket.at,
        });
      }
    },
  },
  entries<number>({
    key: /^clicks\/(\d+)$/,
    table: "match_clicks",
    owner: { column: "match_id", numeric: true },
    entry: { column: "address" },
    value: "clicks",
    split: (text) => new Map(Object.entries(parseJson(text, recordOf(isNumber), "clicks"))),
    join: (byKey) => JSON.stringify(Object.fromEntries(byKey)),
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
    for (const table of tables) {
      for (const [key, value] of await table.load(sql)) {
        this.values.set(key, value);
        this.written.set(key, value);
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
    return tables.some((table) => table.key.test(key));
  }

  private save(key: string) {
    const table = tables.find((candidate) => candidate.key.test(key));
    if (!table) throw new Error(`no table keeps "${key.split("/")[0]}"`);
    const groups = key.match(table.key)!;
    this.writer.put(`kv:${key}`, async (sql) => {
      const now = this.values.get(key) ?? null;
      const before = this.written.get(key) ?? null;
      if (now === before) return;
      await table.write(sql, groups, now, before);
      return () => {
        if (now === null) this.written.delete(key);
        else this.written.set(key, now);
      };
    });
  }
}

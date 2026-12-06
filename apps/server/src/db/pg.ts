// The server's Postgres: the connection, the
// migrations, and the writer that saves changes in the background.
//
// The server keeps its working data in memory, as it always has: every read
// is immediate and the rules stay synchronous. Postgres is where that data
// lives: it is read once at start, and each change is written just after,
// in the background, a few times a second. A stop of the server (SIGTERM)
// writes what is left before it exits. One server process owns the
// database: a second one would not see the first one's changes.

import { messageOf } from "@kingofthemine/core";
import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import pg from "pg";

// bigint columns hold gem counts and times in seconds: all within JavaScript's safe integers.
pg.types.setTypeParser(pg.types.builtins.INT8, (text) => Number(text));

export type Db = pg.Pool;
export type Sql = pg.PoolClient | pg.Pool;

export function openDb(url: string, options: { schema?: string } = {}): Db {
  const pool = new pg.Pool({
    connectionString: url,
    max: 4,
    ...(options.schema ? { options: `-c search_path=${options.schema}` } : {}),
  });
  pool.on("error", (err) => console.warn(`postgres: ${err.message}`));
  return pool;
}

const migrationsDir = fileURLToPath(new URL("./migrations/", import.meta.url));

/** Applies the migrations not applied yet, in the order of their names, each in its own transaction. */
export async function migrate(db: Db): Promise<string[]> {
  const client = await db.connect();
  try {
    // One server migrates at a time.
    await client.query("SELECT pg_advisory_lock(4242)");
    await client.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const done = new Set(
      (await client.query<{ name: string }>("SELECT name FROM schema_migrations")).rows.map((row) => row.name),
    );
    const applied: string[] = [];
    for (const name of readdirSync(migrationsDir)
      .filter((file) => file.endsWith(".sql"))
      .sort()) {
      if (done.has(name)) continue;
      await client.query("BEGIN");
      try {
        await client.query(readFileSync(`${migrationsDir}${name}`, "utf8"));
        await client.query("INSERT INTO schema_migrations (name) VALUES ($1)", [name]);
        await client.query("COMMIT");
      } catch (err) {
        await client.query("ROLLBACK");
        throw new Error(`migration ${name}: ${messageOf(err)}`);
      }
      applied.push(name);
    }
    return applied;
  } finally {
    await client.query("SELECT pg_advisory_unlock(4242)").catch(() => undefined);
    client.release();
  }
}

/**
 * A write waiting to be sent: the latest one for a key replaces the one
 * before. It may return what to do once its transaction is committed.
 */
export type Write = (sql: pg.PoolClient) => Promise<(() => void) | undefined>;

/**
 * Saves changes in the background. Each change has a key (a row, or a group
 * of rows); only the last change of a key is written. Every tick, the
 * waiting writes go out in one transaction; when it fails, they wait for the
 * next tick, unless a newer change of the same key came in between.
 */
export class Writer {
  private waiting = new Map<string, Write>();
  private running: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private failures = 0;

  constructor(
    private readonly db: Db,
    private readonly everyMs = 200,
  ) {}

  put(key: string, write: Write) {
    this.waiting.set(key, write);
    if (!this.timer) {
      this.timer = setTimeout(() => void this.flush().catch(() => undefined), this.everyMs);
      this.timer.unref?.();
    }
  }

  get pending(): number {
    return this.waiting.size;
  }

  /** Writes everything waiting now. */
  async flush(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.running) await this.running;
    if (this.waiting.size === 0) return;
    const batch = this.waiting;
    this.waiting = new Map();
    this.running = this.send(batch).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async send(batch: Map<string, Write>) {
    const client = await this.db.connect().catch((err: Error) => {
      this.retry(batch, err);
      return null;
    });
    if (!client) return;
    try {
      await client.query("BEGIN");
      const done: Array<() => void> = [];
      for (const write of batch.values()) {
        const after = await write(client);
        if (after) done.push(after);
      }
      await client.query("COMMIT");
      for (const after of done) after();
      this.failures = 0;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      this.retry(batch, err as Error);
    } finally {
      client.release();
    }
  }

  /** Puts a failed batch back, behind nothing newer, and tries again later. */
  private retry(batch: Map<string, Write>, err: Error) {
    this.failures++;
    if (this.failures === 1 || this.failures % 50 === 0) {
      console.warn(`postgres: ${batch.size} changes wait (${err.message})`);
    }
    for (const [key, write] of batch) {
      if (!this.waiting.has(key)) this.waiting.set(key, write);
    }
    if (!this.timer) {
      this.timer = setTimeout(
        () => void this.flush().catch(() => undefined),
        Math.min(5000, this.everyMs * 2 ** Math.min(this.failures, 5)),
      );
      this.timer.unref?.();
    }
  }
}

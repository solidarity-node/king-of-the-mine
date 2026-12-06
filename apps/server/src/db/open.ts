// Opens the server's Postgres: applies the
// migrations, then reads every table into memory.

import { PgGameStore } from "./games.ts";
import { PgKeyValue } from "./kv.ts";
import { Writer, migrate, openDb, type Db } from "./pg.ts";

export interface Storage {
  db: Db;
  writer: Writer;
  /** Sessions, accounts, homes, challenges, the story, the shop, profiles, bots and clicks. */
  kv: PgKeyValue;
  /** The matches and their players. */
  games: PgGameStore;
  /** Writes what is left, then closes the connections. */
  close(): Promise<void>;
}

export async function openStorage(
  url: string,
  options: { schema?: string; writeEveryMs?: number } = {},
): Promise<Storage> {
  const db = openDb(url, { schema: options.schema });
  const applied = await migrate(db);
  if (applied.length > 0) console.log(`postgres: applied ${applied.join(", ")}`);
  const writer = new Writer(db, options.writeEveryMs);
  const kv = new PgKeyValue(writer);
  await kv.load(db);
  const games = new PgGameStore(writer);
  await games.read(db);
  return {
    db,
    writer,
    kv,
    games,
    async close() {
      await writer.flush();
      const left = writer.pending;
      await db.end();
      if (left > 0) throw new Error(`${left} changes could not be written to Postgres`);
    },
  };
}

// Copies the server's former JSON files (DATA_DIR, .data by default) into
// Postgres, once: `make db-import`. It refuses a
// database that already holds data, unless given --force. The JSON files
// stay where they are; the bots' keys go to bots.json, beside them.

import { existsSync, readFileSync } from "node:fs";
import { fromStored } from "../game/match.ts";
import { isString, parseJson, recordOf } from "../shape.ts";
import { FileStorage } from "./fileStorage.ts";
import { isSavedGames } from "./games.ts";
import { openStorage } from "./open.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const dir = process.env.DATA_DIR ?? ".data";
const force = process.argv.includes("--force");

const storage = await openStorage(url);
if (!force && (storage.kv.keys().length > 0 || storage.games.load() !== null)) {
  console.error("the database already holds data; run with --force to import over it");
  await storage.close();
  process.exit(1);
}

let keys = 0;
// Keys of former versions that the server no longer reads: the bots' own race and mark.
const skipped = new Map<string, number>();
for (const file of ["state.json", "homes.json", "challenges.json", "campaign.json", "shop.json", "stats.json"]) {
  const path = `${dir}/${file}`;
  if (!existsSync(path)) continue;
  const values = parseJson(readFileSync(path, "utf8"), recordOf(isString), file);
  for (const [key, value] of Object.entries(values)) {
    // The bots' keys are secrets: they go to the data folder, never to the database.
    if (key === "bots.keys") {
      const bots = new FileStorage(`${dir}/bots.json`);
      if (bots.get(key) === null) bots.set(key, value);
      console.log(`bots.keys: kept in ${dir}/bots.json`);
      continue;
    }
    if (!storage.kv.keeps(key)) {
      const kind = key.replace(/g1[0-9a-z]{38}/g, "<address>").replace(/\d+/g, "<n>");
      skipped.set(kind, (skipped.get(kind) ?? 0) + 1);
      continue;
    }
    storage.kv.set(key, value);
    keys++;
  }
  console.log(`${file}: ${Object.keys(values).length} keys`);
}
for (const [kind, count] of skipped) console.log(`skipped ${count} × ${kind}: no longer read by the server`);
const games = `${dir}/games.json`;
if (existsSync(games)) {
  const saved = parseJson(readFileSync(games, "utf8"), isSavedGames, "games.json");
  // Matches saved by an older server, filled in to the current engine.
  const matches = saved.matches.map(({ journal, ...stored }) => ({
    ...fromStored(stored),
    ...(journal ? { journal } : {}),
  }));
  storage.games.save({ ...saved, matches, forgotten: [] });
  console.log(`games.json: ${saved.players.length} players, ${saved.matches.length} matches`);
}
await storage.close();
console.log(`imported ${keys} keys into Postgres`);

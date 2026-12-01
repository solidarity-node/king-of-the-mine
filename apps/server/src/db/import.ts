// Copies the server's former JSON files (DATA_DIR, .data by default) into
// Postgres, once: `make db-import`. It refuses a
// database that already holds data, unless given --force. The JSON files
// stay where they are; the bots' keys go to bots.json, beside them.

import { existsSync, readFileSync } from "node:fs";
import { FileStorage } from "../storage.ts";
import { openStorage } from "./storage.ts";

const url = process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL is required");
  process.exit(1);
}
const dir = process.env.DATA_DIR ?? ".data";
const force = process.argv.includes("--force");

const s = await openStorage(url);
if (!force && (s.kv.keys().length > 0 || s.games.load() !== null)) {
  console.error("the database already holds data; run with --force to import over it");
  await s.close();
  process.exit(1);
}

let keys = 0;
// Keys of former versions that the server no longer reads (the bots' own race and mark, before 1 December).
const skipped = new Map<string, number>();
for (const file of ["state.json", "homes.json", "challenges.json", "campaign.json", "shop.json", "stats.json"]) {
  const path = `${dir}/${file}`;
  if (!existsSync(path)) continue;
  const values = JSON.parse(readFileSync(path, "utf8")) as Record<string, string>;
  for (const [k, v] of Object.entries(values)) {
    // The bots' keys are secrets: they go to the data folder, never to the database.
    if (k === "bots.keys") {
      const bots = new FileStorage(`${dir}/bots.json`);
      if (bots.get(k) === null) bots.set(k, v);
      console.log(`bots.keys: kept in ${dir}/bots.json`);
      continue;
    }
    if (!s.kv.keeps(k)) {
      const kind = k.replace(/g1[0-9a-z]{38}/g, "<address>").replace(/\d+/g, "<n>");
      skipped.set(kind, (skipped.get(kind) ?? 0) + 1);
      continue;
    }
    s.kv.set(k, v);
    keys++;
  }
  console.log(`${file}: ${Object.keys(values).length} keys`);
}
for (const [kind, n] of skipped) console.log(`skipped ${n} × ${kind}: no longer read by the server`);
const games = `${dir}/games.json`;
if (existsSync(games)) {
  const raw = readFileSync(games, "utf8");
  s.games.save(raw);
  const saved = JSON.parse(raw) as { players: unknown[]; matches: unknown[] };
  console.log(`games.json: ${saved.players.length} players, ${saved.matches.length} matches`);
}
await s.close();
console.log(`imported ${keys} keys into Postgres`);

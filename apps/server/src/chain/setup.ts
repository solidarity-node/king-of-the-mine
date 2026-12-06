// What the realms' admin sets up: the server key, the shop's catalogue and the
// story. On gnodev the server key is the admin and does it at start (serverKey.ts); on
// another chain the admin runs adminSetup.ts. Each step sends only what is missing.

import { readAddress, readJSON, type ChainReader, type LevelDef, type RealmCall } from "@kingofthemine/core";
import { campaignCalls } from "../progress/campaign.ts";
import { catalogueCalls, type ChainCatalog } from "../shop/shop.ts";

const env = process.env;
export const realmPaths = {
  gamePath: env.GAME_PATH ?? "gno.land/r/nym-kingofthemine042/game/v1",
  playersPath: env.PLAYERS_PATH ?? "gno.land/r/nym-kingofthemine042/players",
  shopPath: env.SHOP_PATH ?? "gno.land/r/nym-kingofthemine042/shop/v1",
  campaignPath: env.CAMPAIGN_PATH ?? "gno.land/r/nym-kingofthemine042/campaign/v1",
};

// Gas asked, about twice what was used on gnodev.
const serverGas = 10_000_000;
/** Ten items of the catalogue: 7.7 to 11.8 M used. */
const catalogueGas = 25_000_000;
/**
 * Six chapters or levels of the story. A level uses ~7 M to add, plus ~0.4 M
 * for each level already there (the realm rewrites its list): up to ~190 M
 * for six of the 64.
 */
const campaignGas = 200_000_000;

export interface Admin {
  reader: Pick<ChainReader, "qeval">;
  /** The address of the key that sends the calls. */
  me: string;
  /** Sends calls to a realm in one transaction. */
  send(label: string, pkgPath: string, calls: RealmCall[], gasWanted: number): Promise<unknown>;
}

/** Makes `server` the players realm's server key. */
export async function ensureServerKey(a: Admin, server: string): Promise<void> {
  const path = realmPaths.playersPath;
  if ((await readAddress(a.reader, path, "Server()")) === server) return;
  const admin = await readAddress(a.reader, path, "Admin()");
  if (admin !== a.me)
    return console.warn(`players: the server key is not ${server}; the admin ${admin} calls SetServer(${server})`);
  await a.send("Set the server key", path, [{ func: "SetServer", args: [server] }], serverGas);
  console.log(`players: ${server} is the server key`);
}

/** Adds the shop's missing packs and premium items, ten a transaction. */
export async function ensureCatalogue(a: Admin): Promise<void> {
  const path = realmPaths.shopPath;
  const catalog = await readJSON<ChainCatalog>(a.reader, path, 'CatalogJSON("")');
  const calls = catalogueCalls(new Set([...catalog.packs, ...catalog.items].map((i) => i.id)));
  if (await sendAsAdmin(a, "Add shop items", path, calls, 10, catalogueGas))
    console.log(`shop: added ${calls.length} packs and items to ${path}`);
}

/** Adds or sets the story's chapters and levels that differ from the server's, six a transaction. Returns whether it changed any. */
export async function ensureCampaign(a: Admin): Promise<boolean> {
  const path = realmPaths.campaignPath;
  const now = await readJSON<{ chapters: string[]; levels: LevelDef[] }>(a.reader, path, "LevelsJSON()");
  const calls = campaignCalls(now);
  const sent = await sendAsAdmin(a, "Add story levels", path, calls, 6, campaignGas);
  if (sent) console.log(`campaign: added or set ${calls.length} chapters and levels in ${path}`);
  return sent;
}

/** Sends `calls` to a realm in batches, if `a.me` is its admin; warns otherwise. Returns whether it sent any. */
async function sendAsAdmin(
  a: Admin,
  label: string,
  path: string,
  calls: RealmCall[],
  batch: number,
  gasWanted: number,
): Promise<boolean> {
  if (calls.length === 0) return false;
  if ((await readAddress(a.reader, path, "Admin()")) !== a.me) {
    console.warn(`${path}: ${calls.length} calls are missing; its admin sends them (adminSetup.ts)`);
    return false;
  }
  for (let i = 0; i < calls.length; i += batch) await a.send(label, path, calls.slice(i, i + batch), gasWanted);
  return true;
}

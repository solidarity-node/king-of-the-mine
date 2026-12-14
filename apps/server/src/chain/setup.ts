// What the realms' admin sets up: the game realm players trusts, the server key,
// the shop's catalogue and the story. On gnodev the server key is the admin and does it at start (serverKey.ts); on
// another chain the admin runs adminSetup.ts. Each step sends only what is missing.

import { readAddress, readString, type ChainReader, type RealmCall } from "@kingofthemine/core";
import { campaignCalls, isCampaignJson } from "../progress/campaign.ts";
import { parseJson } from "../shape.ts";
import { catalogueCalls, isChainCatalog } from "../shop/shop.ts";

const env = process.env;
export const realmPaths = {
  gamePath: env.GAME_PATH ?? "gno.land/r/nym-kingofthemine042/game/v2",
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

/**
 * Makes the game realm of `realmPaths` the one players trusts with ratings and
 * new players. players authorizes the game realm of its code when it is
 * deployed; a chain where it went out before that version, such as Onyx, needs
 * the admin's SetGameRealm once.
 */
export async function ensureGameRealm(admin: Admin): Promise<void> {
  const path = realmPaths.playersPath;
  const game = realmPaths.gamePath;
  if ((await readString(admin.reader, path, "GameRealm()")) === game) return;
  const adminAddress = await readAddress(admin.reader, path, "Admin()");
  if (adminAddress !== admin.me) {
    return console.warn(
      `players: the game realm is not ${game}; the admin ${adminAddress} calls SetGameRealm(${game})`,
    );
  }
  await admin.send("Authorize the game realm", path, [{ func: "SetGameRealm", args: [game] }], serverGas);
  console.log(`players: ${game} is the game realm`);
}

/** Makes `server` the players realm's server key. */
export async function ensureServerKey(admin: Admin, server: string): Promise<void> {
  const path = realmPaths.playersPath;
  if ((await readAddress(admin.reader, path, "Server()")) === server) return;
  const adminAddress = await readAddress(admin.reader, path, "Admin()");
  if (adminAddress !== admin.me) {
    return console.warn(
      `players: the server key is not ${server}; the admin ${adminAddress} calls SetServer(${server})`,
    );
  }
  await admin.send("Set the server key", path, [{ func: "SetServer", args: [server] }], serverGas);
  console.log(`players: ${server} is the server key`);
}

/** Adds the shop's missing packs and premium items, ten a transaction. */
export async function ensureCatalogue(admin: Admin): Promise<void> {
  const path = realmPaths.shopPath;
  const catalog = parseJson(await readString(admin.reader, path, 'CatalogJSON("")'), isChainCatalog, "CatalogJSON");
  const calls = catalogueCalls(new Set([...catalog.packs, ...catalog.items].map((entry) => entry.id)));
  if (await sendAsAdmin(admin, "Add shop items", path, calls, 10, catalogueGas)) {
    console.log(`shop: added ${calls.length} packs and items to ${path}`);
  }
}

/** Adds or sets the story's chapters and levels that differ from the server's, six a transaction. Returns whether it changed any. */
export async function ensureCampaign(admin: Admin): Promise<boolean> {
  const path = realmPaths.campaignPath;
  const onChain = parseJson(await readString(admin.reader, path, "LevelsJSON()"), isCampaignJson, "LevelsJSON");
  const calls = campaignCalls(onChain);
  const sent = await sendAsAdmin(admin, "Add story levels", path, calls, 6, campaignGas);
  if (sent) console.log(`campaign: added or set ${calls.length} chapters and levels in ${path}`);
  return sent;
}

/** Sends `calls` to a realm in batches, if `a.me` is its admin; warns otherwise. Returns whether it sent any. */
async function sendAsAdmin(
  admin: Admin,
  label: string,
  path: string,
  calls: RealmCall[],
  batch: number,
  gasWanted: number,
): Promise<boolean> {
  if (calls.length === 0) return false;
  if ((await readAddress(admin.reader, path, "Admin()")) !== admin.me) {
    console.warn(`${path}: ${calls.length} calls are missing; its admin sends them (adminSetup.ts)`);
    return false;
  }
  for (let i = 0; i < calls.length; i += batch) await admin.send(label, path, calls.slice(i, i + batch), gasWanted);
  return true;
}

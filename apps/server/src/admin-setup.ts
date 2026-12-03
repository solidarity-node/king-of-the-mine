// The admin's one-time setup of the realms on a new chain, such as Onyx
// (deploy/README.md). Run it from the admin's own
// computer, never on the game server: the admin key stays off the server.
// It is safe to run again: it only sends what is missing.
//
//   1. players: makes SERVER_ADDRESS the server key (SetServer), so that the
//      game server can record results and bind email keys;
//   2. shop/v1: adds the diamond packs and the premium items (AddPack, AddItem);
//   3. campaign/v1: adds the story's chapters and levels (AddChapter, AddLevel).
//
// On gnodev the server key is the admin and does all this itself
// (context.ts); on any other chain the realms keep their deployer as admin.
//
//   read -rs ADMIN_MNEMONIC && export ADMIN_MNEMONIC
//   SERVER_ADDRESS=g1… RPC_URL=https://rpc.onyx.testnets.gno.land:443 \
//     pnpm --filter @clickerwars/server exec tsx src/admin-setup.ts

import { ChainReader, KeySigner, qevalString, type LevelDef } from "@clickerwars/core";
import { campaignCalls } from "./campaign.ts";
import { catalogueCalls, type ChainCatalog } from "./shop.ts";

const env = process.env;
const rpcUrl = env.RPC_URL ?? "https://rpc.onyx.testnets.gno.land:443";
const playersPath = env.PLAYERS_PATH ?? "gno.land/r/nym-clickerwars042/players";
const gamePath = env.GAME_PATH ?? "gno.land/r/nym-clickerwars042/clickerwars/v1";
const shopPath = env.SHOP_PATH ?? "gno.land/r/nym-clickerwars042/shop/v1";
const campaignPath = env.CAMPAIGN_PATH ?? "gno.land/r/nym-clickerwars042/campaign/v1";
const serverAddress = env.SERVER_ADDRESS ?? "";

async function main() {
  const mnemonic = env.ADMIN_MNEMONIC?.trim();
  if (!mnemonic) throw new Error("set ADMIN_MNEMONIC, the admin key's seed phrase (read -rs ADMIN_MNEMONIC && export ADMIN_MNEMONIC)");
  if (!/^g1[0-9a-z]{38}$/.test(serverAddress)) throw new Error("set SERVER_ADDRESS, the game server key's g1… address");
  const reader = new ChainReader({ rpcUrl, gamePath, playersPath });
  const signer = await KeySigner.fromMnemonic(mnemonic, rpcUrl);
  const me = await signer.address();
  const addressIn = async (path: string, expr: string) => (await reader.qeval(path, expr)).match(/"(g1[0-9a-z]+)"/)?.[1] ?? "";
  console.log(`admin key ${me} on ${rpcUrl}, ${(await signer.balanceUgnot()) / 1e6} GNOT`);

  // 1. The server key.
  const admin = await addressIn(playersPath, "Admin()");
  if (admin !== me) throw new Error(`the admin of ${playersPath} is ${admin}, not this key ${me}`);
  if ((await addressIn(playersPath, "Server()")) === serverAddress) console.log("players: the server key is set already");
  else {
    await signer.callMany(playersPath, [{ func: "SetServer", args: [serverAddress] }], { gasWanted: 10_000_000, simulate: true });
    console.log(`players: ${serverAddress} is the server key`);
  }

  // 2. The shop's packs and premium items, ten calls a transaction.
  if ((await addressIn(shopPath, "Admin()")) !== me) console.warn(`shop: this key is not the admin of ${shopPath}; skipped`);
  else {
    const catalog = JSON.parse(qevalString(await reader.qeval(shopPath, 'CatalogJSON("")'))) as ChainCatalog;
    const calls = catalogueCalls(new Set([...catalog.packs, ...catalog.items].map((i) => i.id)));
    for (let i = 0; i < calls.length; i += 10) await signer.callMany(shopPath, calls.slice(i, i + 10), { gasWanted: 25_000_000, simulate: true });
    console.log(`shop: ${calls.length} packs and items added`);
  }

  // 3. The story's chapters and levels, six calls a transaction.
  if ((await addressIn(campaignPath, "Admin()")) !== me) console.warn(`campaign: this key is not the admin of ${campaignPath}; skipped`);
  else {
    const now = JSON.parse(qevalString(await reader.qeval(campaignPath, "LevelsJSON()"))) as { chapters: string[]; levels: LevelDef[] };
    const calls = campaignCalls(now);
    for (let i = 0; i < calls.length; i += 6) await signer.callMany(campaignPath, calls.slice(i, i + 6), { gasWanted: 30_000_000, simulate: true });
    console.log(`campaign: ${calls.length} chapters and levels added or set`);
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});

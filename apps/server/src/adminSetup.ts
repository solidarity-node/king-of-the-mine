// The admin's setup of the realms on a new chain, such as Onyx (setup.ts, deploy/README.md).
// Run it from the admin's own computer: the admin key never goes on
// the server. It is safe to run again.
//
//   read -rs ADMIN_MNEMONIC && export ADMIN_MNEMONIC
//   SERVER_ADDRESS=g1… RPC_URL=https://rpc.onyx.testnets.gno.land:443 \
//     pnpm --filter @kingofthemine/server exec tsx src/adminSetup.ts

import { ChainReader, KeySigner, messageOf } from "@kingofthemine/core";
import {
  ensureCampaign,
  ensureCatalogue,
  ensureGameRealm,
  ensureServerKey,
  realmPaths,
  type Admin,
} from "./chain/setup.ts";

const rpcUrl = process.env.RPC_URL ?? "https://rpc.onyx.testnets.gno.land:443";
const serverAddress = process.env.SERVER_ADDRESS ?? "";

async function main() {
  const mnemonic = process.env.ADMIN_MNEMONIC?.trim();
  if (!mnemonic) {
    throw new Error(
      "set ADMIN_MNEMONIC, the admin key's seed phrase (read -rs ADMIN_MNEMONIC && export ADMIN_MNEMONIC)",
    );
  }
  if (!/^g1[0-9a-z]{38}$/.test(serverAddress)) throw new Error("set SERVER_ADDRESS, the game server key's g1… address");
  const signer = await KeySigner.fromMnemonic(mnemonic, rpcUrl);
  const admin: Admin = {
    reader: new ChainReader({ rpcUrl, ...realmPaths }),
    me: await signer.address(),
    send: (_, path, calls, gasWanted) => signer.callMany(path, calls, { gasWanted, simulate: true }),
  };
  console.log(`admin key ${admin.me} on ${rpcUrl}, ${(await signer.balanceUgnot()) / 1e6} GNOT`);
  await ensureGameRealm(admin);
  await ensureServerKey(admin, serverAddress);
  await ensureCatalogue(admin);
  await ensureCampaign(admin);
  console.log("done");
}

main().catch((err) => {
  console.error(messageOf(err));
  process.exit(1);
});

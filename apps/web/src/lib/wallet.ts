import {
  GameServer,
  KeyIdentity,
  guestHandoverText,
  loadOrCreateGuestKey,
  newPrivateKey,
  walletSignInPurpose,
  walletSignInText,
} from "@kingofthemine/core";
import { config } from "./config.ts";
import { browserStorage, saveAccount } from "./session.ts";

// Sign-in with a wallet, free and off chain: the device makes a game key,
// and Adena signs a text that names it, without a transaction. The game
// server then lets the key play for the wallet; the chain hears of the
// wallet only at its first ranked result, paid by the server. The guest
// who signs in hands their progress over with a signature of their own key.

interface AdenaResponse<T = unknown> {
  status: "success" | "failure";
  type?: string;
  message?: string;
  data: T;
}

interface Adena {
  AddEstablish(name: string): Promise<AdenaResponse>;
  GetAccount(): Promise<AdenaResponse<{ address: string; chainId: string }>>;
  SwitchNetwork(chainId: string): Promise<AdenaResponse>;
  DoContract(tx: {
    messages: Array<{
      type: "/vm.m_call";
      value: { caller: string; send: string; pkg_path: string; func: string; args: string[] };
    }>;
    gasFee: number;
    gasWanted: number;
    memo?: string;
  }): Promise<AdenaResponse>;
  /** Missing before Adena 1.24. */
  SignArbitrary?(request: { signer: string; data: string; purpose: string }): Promise<
    AdenaResponse<{
      /** The document Adena signed: tm2's sign-data, with the page's origin. */
      signed?: { msgs?: Array<{ type?: string; value?: { data?: string; origin?: string; purpose?: string } }> };
      signature?: { pubKey?: { value?: string }; signature?: string };
    }>
  >;
}

const gasWanted = 30_000_000;

export const hasAdena = () => typeof window !== "undefined" && "adena" in window;

/** Opens Adena on the game's network; returns it and the wallet's address. */
async function adenaAccount(): Promise<{ adena: Adena; wallet: string }> {
  const adena = (window as unknown as { adena?: Adena }).adena;
  if (!adena) throw new Error("Install the Adena wallet first (adena.app), then reload this page.");
  const established = await adena.AddEstablish("King of the Mine");
  if (established.status !== "success" && established.type !== "ALREADY_CONNECTED")
    throw new Error(established.message || "Adena refused the connection.");
  let account = await adena.GetAccount();
  if (account.status !== "success") throw new Error(account.message || "Adena gave no account.");
  if (account.data.chainId !== config.chainId) {
    const switched = await adena.SwitchNetwork(config.chainId);
    account = await adena.GetAccount();
    if (switched.status !== "success" || account.data.chainId !== config.chainId) {
      throw new Error(`Switch Adena to the ${config.chainId} network, then try again.`);
    }
  }
  return { adena, wallet: account.data.address };
}

/**
 * Buys a pack of diamonds with the wallet: Adena signs BuyDiamonds in
 * the shop realm, with the exact price in ugnot. The realm keeps the diamonds
 * for the wallet's player, so every device of the player sees them.
 */
export async function buyDiamondsWithWallet(shopPath: string, pack: string, ugnot: number): Promise<void> {
  const { adena, wallet } = await adenaAccount();
  const res = await adena.DoContract({
    messages: [
      {
        type: "/vm.m_call",
        value: { caller: wallet, send: `${ugnot}ugnot`, pkg_path: shopPath, func: "BuyDiamonds", args: [pack] },
      },
    ],
    gasFee: Math.ceil(gasWanted * config.feePerGas),
    gasWanted,
    memo: "King of the Mine shop",
  });
  if (res.status !== "success") throw new Error(res.message || "Adena did not send the purchase.");
}

const updateAdena = "Update Adena to its latest version, then try again.";

/** Signs in with Adena, free: one signature, no transaction. `step` reports progress in words. */
export async function connectWallet(step: (text: string) => void): Promise<void> {
  step("Waiting for Adena…");
  const { adena, wallet } = await adenaAccount();
  if (!adena.SignArbitrary) throw new Error(updateAdena);

  const keyHex = newPrivateKey();
  const key = await KeyIdentity.create(keyHex);
  const address = await key.address();
  const at = Math.floor(Date.now() / 1000);
  const data = walletSignInText(address, at);
  step("Sign the message in Adena: it is free, no transaction…");
  const res = await adena.SignArbitrary({ signer: wallet, data, purpose: walletSignInPurpose });
  if (res.status !== "success") throw new Error(res.message || "Adena did not sign the message.");
  const doc = res.data.signed?.msgs?.[0];
  const { pubKey, signature } = res.data.signature ?? {};
  // An older Adena signs another document, which the server cannot check.
  if (doc?.type !== "sign/MsgSignData" || doc.value?.data !== data || !doc.value.origin || !pubKey?.value || !signature)
    throw new Error(updateAdena);

  step("Signing in…");
  // The guest of this device hands over their progress, if it is still theirs.
  const guest = await KeyIdentity.create(loadOrCreateGuestKey(browserStorage));
  const guestAddress = await guest.address();
  const handover = await guest.signText(guestHandoverText(guestAddress, address, at));
  const server = new GameServer(config.serverUrl);
  await server.openSession(key);
  await server.signInWithWallet({
    wallet,
    at,
    origin: doc.value.origin,
    pubKey: pubKey.value,
    signature,
    guest: { address: guestAddress, ...handover },
  });
  saveAccount(keyHex, { kind: "wallet", label: wallet });
}

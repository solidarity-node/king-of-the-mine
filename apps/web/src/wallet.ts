import { ChainReader, KeyIdentity, KeySigner, newPrivateKey } from "@clickerwars/core";
import { config } from "./config.ts";
import { saveAccount } from "./session.ts";

// Sign-in with a wallet: the device makes a game
// key; Adena signs one transaction, AuthorizeKey, that puts the key on hold
// for the wallet's player and sends it a little GNOT; the key then calls
// AcceptKey and joins the player. From then on the key plays, without asking
// the wallet: the game server sees the wallet's player, ranked, behind it.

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
    messages: Array<{ type: "/vm.m_call"; value: { caller: string; send: string; pkg_path: string; func: string; args: string[] } }>;
    gasFee: number;
    gasWanted: number;
    memo?: string;
  }): Promise<AdenaResponse>;
}

/** GNOT sent to the game key for its AcceptKey: its fee and the deposit, with a margin. */
const keyAllowance = "300000ugnot";
const gasWanted = 30_000_000;

export const hasAdena = () => typeof window !== "undefined" && "adena" in window;

/** Signs in with Adena; `step` reports progress in words. */
export async function connectWallet(step: (text: string) => void): Promise<void> {
  const adena = (window as unknown as { adena?: Adena }).adena;
  if (!adena) throw new Error("Install the Adena wallet first (adena.app), then reload this page.");

  step("Waiting for Adena…");
  const established = await adena.AddEstablish("Clicker Wars");
  if (established.status !== "success" && established.type !== "ALREADY_CONNECTED") throw new Error(established.message || "Adena refused the connection.");
  let account = await adena.GetAccount();
  if (account.status !== "success") throw new Error(account.message || "Adena gave no account.");
  if (account.data.chainId !== config.chainId) {
    const switched = await adena.SwitchNetwork(config.chainId);
    account = await adena.GetAccount();
    if (switched.status !== "success" || account.data.chainId !== config.chainId) {
      throw new Error(`Switch Adena to the ${config.chainId} network, then try again.`);
    }
  }
  const wallet = account.data.address;

  const keyHex = newPrivateKey();
  const key = await (await KeyIdentity.create(keyHex)).address();
  step("Approve the game key in Adena…");
  const authorized = await adena.DoContract({
    messages: [{ type: "/vm.m_call", value: { caller: wallet, send: keyAllowance, pkg_path: config.playersPath, func: "AuthorizeKey", args: [key] } }],
    gasFee: Math.ceil(gasWanted * config.feePerGas),
    gasWanted,
    memo: "Clicker Wars game key",
  });
  if (authorized.status !== "success") throw new Error(authorized.message || "Adena did not authorize the game key.");

  step("Linking the game key…");
  const reader = new ChainReader({ rpcUrl: config.rpcUrl, gamePath: config.gamePath, playersPath: config.playersPath });
  const playerId = await reader.playerIdOf(wallet);
  if (playerId === null) throw new Error("The wallet has no player yet; try again in a few seconds.");
  const signer = await KeySigner.create(keyHex, config.rpcUrl, { defaultGasWanted: 20_000_000, feePerGas: config.feePerGas });
  await signer.call(config.playersPath, "AcceptKey", [String(playerId)]);
  saveAccount(keyHex, { kind: "wallet", label: wallet });
}

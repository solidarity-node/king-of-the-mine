import { GnoJSONRPCProvider, GnoWallet, MsgCall, decodeTxMessages } from "@gnolang/gno-js-client";
import { TransactionEndpoint, Tx, type BroadcastTxCommitResult } from "@gnolang/tm2-js-client";
import { base64ToBytes, bytesToBase64, utf8 } from "./base64.ts";
import { cleanError, ChainError } from "./chain.ts";
import type { KeyValueStorage } from "./storage.ts";

export interface CallOptions {
  /** Gas requested; the fee paid is gasWanted × feePerGas, rounded up. */
  gasWanted?: number;
  /** Coins sent with the call, in ugnot. */
  sendUgnot?: number;
}

export interface CallResult {
  hash: string;
  height: number;
  /** The value returned by the function, as printed by the VM, e.g. "(1 uint64)". */
  data: string;
  gasUsed: number;
}

/** One call to a realm function, in a transaction that may hold several. */
export interface RealmCall {
  func: string;
  args: string[];
  /** The realm of this call, when it is not the one callMany names. */
  pkgPath?: string;
}

/** Signs and sends calls to realm functions for one account. */
export interface GameSigner {
  address(): Promise<string>;
  call(pkgPath: string, func: string, args: string[], options?: CallOptions): Promise<CallResult>;
  /** Sends several calls in one transaction: one fee, one block, all or nothing. */
  callMany(pkgPath: string, calls: RealmCall[], options?: CallOptions): Promise<CallResult>;
}

export interface FeeConfig {
  /** Gas requested when a call does not say. */
  defaultGasWanted: number;
  /** ugnot per unit of gas: 0.001 on Onyx (1 ugnot per 1000 gas). */
  feePerGas: number;
}

export const defaultFees: FeeConfig = { defaultGasWanted: 30_000_000, feePerGas: 0.001 };

/** A signer backed by a private key held by the app: a guest key or a game key. */
export class KeySigner implements GameSigner {
  private constructor(
    private readonly wallet: GnoWallet,
    private readonly fees: FeeConfig,
    private readonly rpcUrl: string,
  ) {}

  static async create(privateKeyHex: string, rpcUrl: string, fees: FeeConfig = defaultFees): Promise<KeySigner> {
    const wallet = await GnoWallet.fromPrivateKey(hexToBytes(privateKeyHex));
    wallet.connect(await GnoJSONRPCProvider.create(rpcUrl));
    return new KeySigner(wallet, fees, rpcUrl);
  }

  static async fromMnemonic(mnemonic: string, rpcUrl: string, fees: FeeConfig = defaultFees): Promise<KeySigner> {
    const wallet = await GnoWallet.fromMnemonic(mnemonic);
    wallet.connect(await GnoJSONRPCProvider.create(rpcUrl));
    return new KeySigner(wallet, fees, rpcUrl);
  }

  address(): Promise<string> {
    return this.wallet.getAddress();
  }

  /** Signs a text with the key, off-chain: base64 public key and signature (r ‖ s of secp256k1 over sha256). */
  async signText(text: string): Promise<{ pubKey: string; signature: string }> {
    const signer = this.wallet.getSigner();
    const [pubKey, signature] = await Promise.all([signer.getPublicKey(), signer.signData(utf8.encode(text))]);
    return { pubKey: bytesToBase64(pubKey), signature: bytesToBase64(signature) };
  }

  async balanceUgnot(): Promise<number> {
    try {
      return await this.wallet.getBalance("ugnot");
    } catch {
      return 0; // an account the chain has never seen
    }
  }

  async call(pkgPath: string, func: string, args: string[], options: CallOptions = {}): Promise<CallResult> {
    const gasWanted = options.gasWanted ?? this.fees.defaultGasWanted;
    const fee = { gas_wanted: BigInt(gasWanted), gas_fee: `${Math.ceil(gasWanted * this.fees.feePerGas)}ugnot` };
    const funds = options.sendUgnot ? new Map([["ugnot", options.sendUgnot]]) : undefined;
    let res;
    try {
      res = await this.wallet.callMethod(pkgPath, func, args, TransactionEndpoint.BROADCAST_TX_COMMIT, funds, undefined, fee);
    } catch (err) {
      throw new ChainError(cleanError(err instanceof Error ? err.message : String(err)));
    }
    return this.result(res);
  }

  async callMany(pkgPath: string, calls: RealmCall[], options: CallOptions = {}): Promise<CallResult> {
    if (options.sendUgnot) throw new Error("callMany sends no coins");
    const gasWanted = options.gasWanted ?? this.fees.defaultGasWanted;
    const caller = await this.wallet.getAddress();
    const tx: Tx = {
      messages: calls.map((c) => ({
        type_url: "/vm.m_call",
        value: MsgCall.encode({ caller, send: "", max_deposit: "", pkg_path: c.pkgPath ?? pkgPath, func: c.func, args: c.args }).finish(),
      })),
      fee: { gas_wanted: BigInt(gasWanted), gas_fee: `${Math.ceil(gasWanted * this.fees.feePerGas)}ugnot` },
      memo: "",
      signatures: [],
    };
    let res;
    try {
      const signed = await this.wallet.signTransaction(tx, decodeTxMessages);
      res = await this.broadcast(signed);
    } catch (err) {
      throw new ChainError(cleanError(err instanceof Error ? err.message : String(err)));
    }
    return this.result(res);
  }

  /**
   * Sends a signed transaction and waits for its block, through the node's
   * JSON-RPC: unlike the JS client, which keeps only the type of an error,
   * this keeps the node's log, where the realm's panic is ("players: this
   * name is taken").
   */
  private async broadcast(signed: Tx): Promise<BroadcastTxCommitResult> {
    const body = { jsonrpc: "2.0", id: 1, method: "broadcast_tx_commit", params: { tx: bytesToBase64(Tx.encode(signed).finish()) } };
    const response = await fetch(this.rpcUrl, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!response.ok) throw new Error(`node answered ${response.status}`);
    const out = (await response.json()) as { result?: BroadcastTxCommitResult; error?: { message?: string; data?: string } };
    if (!out.result) throw new Error(out.error?.data || out.error?.message || "the node gave no result");
    return out.result;
  }

  private result(res: BroadcastTxCommitResult): CallResult {
    for (const step of [res.check_tx, res.deliver_tx]) {
      if (step?.ResponseBase?.Error) {
        throw new ChainError(cleanError(`${step.ResponseBase.Log ?? ""} ${JSON.stringify(step.ResponseBase.Error)}`));
      }
    }
    const data = res.deliver_tx?.ResponseBase?.Data;
    return {
      hash: res.hash,
      height: Number(res.height),
      data: data ? utf8.decode(base64ToBytes(data)) : "",
      gasUsed: Number(res.deliver_tx?.GasUsed ?? 0),
    };
  }
}

/**
 * A key held by the app that proves which address it holds, without a
 * connection to the chain: the guest key opens its session on the game
 * server with it (sessionMessage).
 */
export class KeyIdentity {
  private constructor(private readonly wallet: GnoWallet) {}

  static async create(privateKeyHex: string): Promise<KeyIdentity> {
    return new KeyIdentity(await GnoWallet.fromPrivateKey(hexToBytes(privateKeyHex)));
  }

  address(): Promise<string> {
    return this.wallet.getAddress();
  }

  /** Signs a text with the key: base64 public key and signature (r ‖ s of secp256k1 over sha256). */
  async signText(text: string): Promise<{ pubKey: string; signature: string }> {
    const signer = this.wallet.getSigner();
    const [pubKey, signature] = await Promise.all([signer.getPublicKey(), signer.signData(utf8.encode(text))]);
    return { pubKey: bytesToBase64(pubKey), signature: bytesToBase64(signature) };
  }
}

const guestKeyName = "clickerwars.guestKey";

/** A new random private key, in hex. */
export function newPrivateKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** The guest private key kept by this device, created on first use. */
export function loadOrCreateGuestKey(storage: KeyValueStorage): string {
  const existing = storage.get(guestKeyName);
  if (existing) return existing;
  const hex = newPrivateKey();
  storage.set(guestKeyName, hex);
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return out;
}

import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { base64ToBytes, utf8 } from "./base64.ts";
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

/** Signs and sends calls to realm functions for one account. */
export interface GameSigner {
  address(): Promise<string>;
  call(pkgPath: string, func: string, args: string[], options?: CallOptions): Promise<CallResult>;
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
  ) {}

  static async create(privateKeyHex: string, rpcUrl: string, fees: FeeConfig = defaultFees): Promise<KeySigner> {
    const wallet = await GnoWallet.fromPrivateKey(hexToBytes(privateKeyHex));
    wallet.connect(await GnoJSONRPCProvider.create(rpcUrl));
    return new KeySigner(wallet, fees);
  }

  address(): Promise<string> {
    return this.wallet.getAddress();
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
    for (const step of [res.check_tx, res.deliver_tx]) {
      if (step?.ResponseBase?.Error) {
        throw new ChainError(cleanError(step.ResponseBase.Log || JSON.stringify(step.ResponseBase.Error)));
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

const guestKeyName = "clickerwars.guestKey";

/** The guest private key kept by this device, created on first use. */
export function loadOrCreateGuestKey(storage: KeyValueStorage): string {
  const existing = storage.get(guestKeyName);
  if (existing) return existing;
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
  storage.set(guestKeyName, hex);
  return hex;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(hex.slice(2 * i, 2 * i + 2), 16);
  return out;
}

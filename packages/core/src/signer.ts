import { GnoJSONRPCProvider, GnoWallet, MsgCall, decodeTxMessages } from "@gnolang/gno-js-client";
import {
  ResponseDeliverTx,
  TransactionEndpoint,
  Tx,
  type BroadcastTxCommitResult,
  type Provider,
} from "@gnolang/tm2-js-client";
import { base64ToBytes, bytesToBase64, utf8 } from "./base64.ts";
import { ChainError, cleanError, messageOf } from "./errors.ts";
import { rpcRequest } from "./rpc.ts";
import type { KeyValueStorage } from "./storage.ts";

export interface CallOptions {
  /** Gas requested; the fee paid is gasWanted × feePerGas, rounded up. With simulate, half the most the run may use. */
  gasWanted?: number;
  /**
   * Asks the node to run the transaction first, without keeping it, and asks
   * the gas it used, plus a margin, rather than gasWanted: the fee is paid on
   * the gas asked, used or not. callMany only.
   */
  simulate?: boolean;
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

/**
 * How a KeySigner reaches the node. Both default to the node at rpcUrl; a
 * test passes fakes, so that no request leaves the machine.
 */
export interface ChainConnection {
  /** The JS client's provider: the chain id, the account's number and sequence, the balance. */
  provider?: Provider;
  /** The fetch of the requests this file sends itself: the gas simulation and the broadcast. */
  fetchFn?: typeof fetch;
}

/** The gas a simulated transaction asks: what its run used, plus this margin in percent… */
const simulatedGasMarginPercent = 10;
/** …and this much more, for a state that moved between the simulation and the block. */
const simulatedGasExtra = 1_000_000;

/** A signer backed by a private key held by the app: a guest key or a game key. */
export class KeySigner implements GameSigner {
  private constructor(
    private readonly wallet: GnoWallet,
    private readonly fees: FeeConfig,
    private readonly rpcUrl: string,
    private readonly fetchFn: typeof fetch | undefined,
  ) {}

  static async create(
    privateKeyHex: string,
    rpcUrl: string,
    fees: FeeConfig = defaultFees,
    connection: ChainConnection = {},
  ): Promise<KeySigner> {
    return KeySigner.connected(await GnoWallet.fromPrivateKey(hexToBytes(privateKeyHex)), rpcUrl, fees, connection);
  }

  static async fromMnemonic(
    mnemonic: string,
    rpcUrl: string,
    fees: FeeConfig = defaultFees,
    connection: ChainConnection = {},
  ): Promise<KeySigner> {
    return KeySigner.connected(await GnoWallet.fromMnemonic(mnemonic), rpcUrl, fees, connection);
  }

  private static async connected(
    wallet: GnoWallet,
    rpcUrl: string,
    fees: FeeConfig,
    connection: ChainConnection,
  ): Promise<KeySigner> {
    wallet.connect(connection.provider ?? (await GnoJSONRPCProvider.create(rpcUrl)));
    return new KeySigner(wallet, fees, rpcUrl, connection.fetchFn);
  }

  address(): Promise<string> {
    return this.wallet.getAddress();
  }

  /** Signs a text with the key, off-chain (signTextWith). */
  signText(text: string): Promise<{ pubKey: string; signature: string }> {
    return signTextWith(this.wallet, text);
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
    const fee = this.feeFor(gasWanted);
    const funds = options.sendUgnot ? new Map([["ugnot", options.sendUgnot]]) : undefined;
    let answer: BroadcastTxCommitResult;
    try {
      answer = await this.wallet.callMethod(
        pkgPath,
        func,
        args,
        TransactionEndpoint.BROADCAST_TX_COMMIT,
        funds,
        undefined,
        fee,
      );
    } catch (err) {
      throw new ChainError(cleanError(messageOf(err)));
    }
    return this.result(answer);
  }

  async callMany(pkgPath: string, calls: RealmCall[], options: CallOptions = {}): Promise<CallResult> {
    if (options.sendUgnot) throw new Error("callMany sends no coins");
    let gasWanted = options.gasWanted ?? this.fees.defaultGasWanted;
    const caller = await this.wallet.getAddress();
    const tx = (gas: number): Tx => ({
      messages: calls.map((call) => ({
        type_url: "/vm.m_call",
        value: MsgCall.encode({
          caller,
          send: "",
          max_deposit: "",
          pkg_path: call.pkgPath ?? pkgPath,
          func: call.func,
          args: call.args,
        }).finish(),
      })),
      fee: this.feeFor(gas),
      memo: "",
      signatures: [],
    });
    let answer: BroadcastTxCommitResult;
    try {
      // The run may use up to twice gasWanted; the fee is then on what it used.
      if (options.simulate) gasWanted = await this.gasFor(tx(2 * gasWanted));
      const signed = await this.wallet.signTransaction(tx(gasWanted), decodeTxMessages);
      answer = await this.broadcast(signed);
    } catch (err) {
      throw new ChainError(cleanError(messageOf(err)));
    }
    return this.result(answer);
  }

  /** The fee of a transaction asking for `gas`: gas × feePerGas, rounded up, in ugnot. */
  private feeFor(gas: number): { gas_wanted: bigint; gas_fee: string } {
    return { gas_wanted: BigInt(gas), gas_fee: `${Math.ceil(gas * this.fees.feePerGas)}ugnot` };
  }

  /**
   * The gas to ask for a transaction: what the node used to run it without
   * keeping it, plus simulatedGasMarginPercent and simulatedGasExtra. A run
   * that fails throws, as the transaction would. The query goes through the
   * node's JSON-RPC: the JS client's estimateGas encodes the transaction
   * twice, and the node cannot read it.
   */
  private async gasFor(tx: Tx): Promise<number> {
    const signed = await this.wallet.signTransaction(tx, decodeTxMessages);
    const params = {
      path: ".app/simulate",
      data: bytesToBase64(Tx.encode(signed).finish()),
      height: "0",
      prove: false,
    };
    type Answer = { response?: { ResponseBase?: { Error?: unknown; Log?: string }; Value?: string } };
    const response = (await rpcRequest<Answer>(this.rpcUrl, "abci_query", params, this.fetchFn))?.response;
    if (!response) throw new Error("the node gave no answer");
    if (response.ResponseBase?.Error || !response.Value)
      throw new Error(response.ResponseBase?.Log || JSON.stringify(response.ResponseBase?.Error ?? "no result"));
    const run = ResponseDeliverTx.decode(base64ToBytes(response.Value));
    if (run.response_base?.error) throw new Error(run.response_base.log || run.response_base.error.type_url);
    return Math.ceil((Number(run.gas_used) * (100 + simulatedGasMarginPercent)) / 100) + simulatedGasExtra;
  }

  /**
   * Sends a signed transaction and waits for its block, through the node's
   * JSON-RPC: unlike the JS client, which keeps only the type of an error,
   * this keeps the node's log, where the realm's panic is ("players: this
   * name is taken").
   */
  private async broadcast(signed: Tx): Promise<BroadcastTxCommitResult> {
    const params = { tx: bytesToBase64(Tx.encode(signed).finish()) };
    const result = await rpcRequest<BroadcastTxCommitResult>(this.rpcUrl, "broadcast_tx_commit", params, this.fetchFn);
    if (!result) throw new Error("the node gave no result");
    return result;
  }

  /** The result of a committed transaction; a step the node refused throws the realm's message. */
  private result(answer: BroadcastTxCommitResult): CallResult {
    for (const step of [answer.check_tx, answer.deliver_tx]) {
      if (step?.ResponseBase?.Error) {
        // The error on its own line: a plain panic in the log reads up to the end of its line (cleanError).
        throw new ChainError(cleanError(`${step.ResponseBase.Log ?? ""}\n${JSON.stringify(step.ResponseBase.Error)}`));
      }
    }
    const data = answer.deliver_tx?.ResponseBase?.Data;
    return {
      hash: answer.hash,
      height: Number(answer.height),
      data: data ? utf8.decode(base64ToBytes(data)) : "",
      gasUsed: Number(answer.deliver_tx?.GasUsed ?? 0),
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

  /** Signs a text with the key (signTextWith). */
  signText(text: string): Promise<{ pubKey: string; signature: string }> {
    return signTextWith(this.wallet, text);
  }
}

/** Signs a text with a wallet's key, off-chain: base64 public key and signature (r ‖ s of secp256k1 over sha256). */
async function signTextWith(wallet: GnoWallet, text: string): Promise<{ pubKey: string; signature: string }> {
  const signer = wallet.getSigner();
  const [pubKey, signature] = await Promise.all([signer.getPublicKey(), signer.signData(utf8.encode(text))]);
  return { pubKey: bytesToBase64(pubKey), signature: bytesToBase64(signature) };
}

const guestKeyName = "kingofthemine.guestKey";

/** A new random private key, in hex. */
export function newPrivateKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Forgets this device's guest key: the next loadOrCreateGuestKey makes a new guest. */
export function forgetGuestKey(storage: KeyValueStorage): void {
  storage.remove(guestKeyName);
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
  for (let index = 0; index < out.length; index++) out[index] = parseInt(hex.slice(2 * index, 2 * index + 2), 16);
  return out;
}

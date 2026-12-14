// The server's key on chain: it records the results,
// binds the keys of email accounts, grants the shop's items and sends GNOT
// for the cards, one transaction at a time. The game runs without the chain:
// the key keeps trying to connect, and what needs the chain waits or is
// refused until it answers.

import {
  type CallResult,
  type ChainReader,
  KeySigner,
  type RealmCall,
  RequestQueue,
  messageOf,
} from "@kingofthemine/core";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { type OnApplicationBootstrap, type OnModuleDestroy, ServiceUnavailableException } from "@nestjs/common";
import { type Config, isLocalUrl } from "../config/config.ts";
import { type Admin, ensureServerKey } from "./setup.ts";

// The well-known gnodev test1 seed (gno.land/pkg/integration DefaultAccount_Seed).
const devSeed =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

/** What a part of the server reads on chain: the realms' paths, the player of a key, and a query. */
export interface ChainReads {
  readonly config: { gamePath: string; playersPath: string };
  playerIdOf(address: string): Promise<number | null>;
  qeval(pkgPath: string, expression: string): Promise<string>;
}

/** What a part of the server signs with the server key: calls to a realm. */
export type RealmSigner = Pick<KeySigner, "callMany">;

/** The server key as the parts that send through it use it: whether the chain answers, and a transaction after the others. */
export interface KeyQueue {
  readonly connected: boolean;
  send<T>(label: string, work: (signer: RealmSigner) => Promise<T>): Promise<T>;
}

/** A step run once the chain answers, before the key is used for anything else: a realm set up, the results recorder made. */
export type ConnectStep = (admin: Admin, signer: KeySigner) => Promise<void>;

export class ServerKey implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly queue = new RequestQueue();
  private readonly steps: ConnectStep[] = [];
  private provider: GnoJSONRPCProvider | null = null;
  private signer: KeySigner | null = null;
  private retry: ReturnType<typeof setTimeout> | null = null;

  private constructor(
    private readonly config: Config,
    private readonly reader: ChainReader,
    private readonly mnemonic: string,
    private readonly wallet: GnoWallet,
    /** The server key's address. */
    readonly address: string,
  ) {}

  /** The server key, from SERVER_MNEMONIC, or gnodev's public key with DEV=1 on a chain of this machine. */
  static async open(config: Config, reader: ChainReader): Promise<ServerKey> {
    if (config.dev && !isLocalUrl(config.rpcUrl)) {
      throw new Error(
        `DEV=1 is for a local chain only, and RPC_URL is ${config.rpcUrl}: remove DEV and set SERVER_MNEMONIC`,
      );
    }
    const mnemonic = process.env.SERVER_MNEMONIC ?? (config.dev ? devSeed : undefined);
    if (!mnemonic) throw new Error("SERVER_MNEMONIC is required (or DEV=1 on a local chain)");
    const wallet = await GnoWallet.fromMnemonic(mnemonic);
    return new ServerKey(config, reader, mnemonic, wallet, await wallet.getAddress());
  }

  /** Whether the chain answered and the key is set up on it. */
  get connected(): boolean {
    return this.provider !== null;
  }

  /** Adds a step to run once the chain answers. Steps run in the order they were added, after the server key is set up. */
  whenConnected(step: ConnectStep): void {
    this.steps.push(step);
  }

  /** Refuses (503) what needs the chain until it answers. */
  mustBeConnected(): KeySigner {
    if (!this.signer) throw new ServiceUnavailableException("the chain cannot be reached; try again in a minute");
    return this.signer;
  }

  /** Runs `work` with the key after the key's transactions before it. Refused (503) until the chain answers. */
  send<T>(label: string, work: (signer: KeySigner) => Promise<T>): Promise<T> {
    const signer = this.mustBeConnected();
    return this.queue.enqueue(label, () => work(signer));
  }

  /** Sends calls to a realm in one transaction. Refused (503) until the chain answers. */
  call(label: string, pkgPath: string, calls: RealmCall[], gasWanted: number): Promise<CallResult> {
    return this.send(label, (signer) => signer.callMany(pkgPath, calls, { gasWanted, simulate: true }));
  }

  /** The ugnot a key holds; 0 until the chain answers. */
  balance(address: string): Promise<number> {
    return this.provider ? this.provider.getBalance(address, "ugnot") : Promise.resolve(0);
  }

  /** Sends ugnot from the server key. */
  async transfer(address: string, ugnot: number): Promise<void> {
    const gasWanted = 2_000_000;
    const fee = { gas_wanted: BigInt(gasWanted), gas_fee: `${Math.ceil(gasWanted * this.config.feePerGas)}ugnot` };
    await this.queue.enqueue("transfer", () =>
      this.wallet.transferFunds(address, new Map([["ugnot", ugnot]]), TransactionEndpoint.BROADCAST_TX_COMMIT, fee),
    );
  }

  /** Starts connecting once every module has added its steps; tries again every 30 seconds. */
  onApplicationBootstrap(): void {
    const keepConnecting = async () => {
      try {
        await this.connect();
      } catch (err) {
        console.warn(`chain not reachable (${messageOf(err)}); the game runs, results wait`);
        this.retry = setTimeout(() => void keepConnecting(), 30_000);
        this.retry.unref();
      }
    };
    void keepConnecting();
  }

  onModuleDestroy(): void {
    if (this.retry) clearTimeout(this.retry);
  }

  private async connect(): Promise<void> {
    const provider = await GnoJSONRPCProvider.create(this.config.rpcUrl);
    const network = (await provider.getStatus()).node_info.network;
    if (network !== this.config.chainId) {
      throw new Error(
        `the node at ${this.config.rpcUrl} is on chain ${network}, not ${this.config.chainId} (CHAIN_ID)`,
      );
    }
    this.wallet.connect(provider);
    const signer = await KeySigner.fromMnemonic(this.mnemonic, this.config.rpcUrl, {
      defaultGasWanted: this.config.recordGas,
      feePerGas: this.config.feePerGas,
    });
    // On gnodev the server key is the realms' admin and sets them up itself (setup.ts).
    const admin: Admin = {
      reader: this.reader,
      me: this.address,
      send: (label, path, calls, gasWanted) =>
        this.queue.enqueue(label, () => signer.callMany(path, calls, { gasWanted, simulate: true })),
    };
    await ensureServerKey(admin, this.address);
    for (const step of this.steps) await step(admin, signer);
    this.provider = provider;
    this.signer = signer;
    console.log(`chain ${this.config.rpcUrl}: results go to ${this.config.gamePath}`);
  }
}

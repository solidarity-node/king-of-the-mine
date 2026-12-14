import { base64ToBytes, bytesToBase64, utf8 } from "./base64.ts";
import { ChainError, cleanError } from "./errors.ts";
import { qevalString, qevalValues } from "./gnovalue.ts";
import { rpcRequest } from "./rpc.ts";

export interface ChainConfig {
  /** JSON-RPC endpoint of a Gno node, e.g. http://127.0.0.1:26657 */
  rpcUrl: string;
  /** Package path of the game realm, e.g. gno.land/r/nym-kingofthemine042/game/v2 */
  gamePath: string;
  /** Package path of the players realm. */
  playersPath: string;
}

/**
 * Reads the game without transactions, through the vm/qeval query. It only
 * needs fetch, so it works in browsers, Node and React Native.
 */
export class ChainReader {
  constructor(
    readonly config: ChainConfig,
    private readonly fetchFn: typeof fetch = (...args) => fetch(...args),
  ) {}

  /** Evaluates a read-only expression in a package and returns the raw result. */
  async qeval(pkgPath: string, expression: string): Promise<string> {
    const data = bytesToBase64(utf8.encode(`${pkgPath}.${expression}`));
    const result = await rpcRequest<{ response?: { ResponseBase?: QueryBase } & QueryBase }>(
      this.config.rpcUrl,
      "abci_query",
      { path: "vm/qeval", data },
      this.fetchFn,
    );
    const response = result?.response;
    const base = response?.ResponseBase ?? response;
    if (base?.Error) throw new ChainError(cleanError(base.Log || JSON.stringify(base.Error)));
    return base?.Data ? utf8.decode(base64ToBytes(base.Data)) : "";
  }

  /**
   * The id on the chain of the player holding an address (PlayerIDOf in
   * r/players), or null. Not the game server's number of a player
   * (GameServer.serverPlayerIdOf).
   */
  async playerIdOf(address: string): Promise<number | null> {
    if (!isAddress(address)) throw new ChainError(`not an address: ${JSON.stringify(address.slice(0, 64))}`);
    const [id, found] = qevalValues(await this.qeval(this.config.playersPath, `PlayerIDOf("${address}")`));
    return found?.[0] === "true" && id ? Number(id[0]) : null;
  }

  /** The chain's id, as wallets sign with it: "onyx-1" on Onyx, "dev" on gnodev. */
  async chainId(): Promise<string> {
    const status = await rpcRequest<{ node_info?: { network?: string } }>(
      this.config.rpcUrl,
      "status",
      {},
      this.fetchFn,
    );
    const id = status?.node_info?.network;
    if (!id) throw new ChainError("the node gave no chain id");
    return id;
  }
}

type Qeval = Pick<ChainReader, "qeval">;

/** Evaluates an expression that returns a string. */
export async function readString(reader: Qeval, pkgPath: string, expression: string): Promise<string> {
  return qevalString(await reader.qeval(pkgPath, expression));
}

/** Evaluates an expression that returns an address, such as Admin(): "" when there is none. */
export async function readAddress(reader: Qeval, pkgPath: string, expression: string): Promise<string> {
  return (await reader.qeval(pkgPath, expression)).match(/"(g1[0-9a-z]+)"/)?.[1] ?? "";
}

interface QueryBase {
  Error?: unknown;
  Data?: string;
  Log?: string;
}

/** Whether text is a gno.land address: "g1" then 38 characters of bech32, which has no 1, b, i or o. */
export function isAddress(text: string): boolean {
  return /^g1[02-9ac-hj-np-z]{38}$/.test(text);
}

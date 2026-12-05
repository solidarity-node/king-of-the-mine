import { base64ToBytes, bytesToBase64, utf8 } from "./base64.ts";
import { qevalString, qevalValues } from "./gnovalue.ts";
import type { MatchView, OpenMatch, PlayerMatch } from "./types.ts";

export interface ChainConfig {
  /** JSON-RPC endpoint of a Gno node, e.g. http://127.0.0.1:26657 */
  rpcUrl: string;
  /** Package path of the game realm, e.g. gno.land/r/nym-clickerwars042/clickerwars/v1 */
  gamePath: string;
  /** Package path of the players realm. */
  playersPath: string;
}

export class ChainError extends Error {}

/**
 * Reads the game without transactions, through the vm/qeval query. It only
 * needs fetch, so it works in browsers, Node and React Native.
 */
export class ChainReader {
  constructor(
    readonly config: ChainConfig,
    private readonly fetchFn: typeof fetch = (...a) => fetch(...a),
  ) {}

  /** Evaluates a read-only expression in a package and returns the raw result. */
  async qeval(pkgPath: string, expression: string): Promise<string> {
    const data = bytesToBase64(utf8.encode(`${pkgPath}.${expression}`));
    const res = await this.fetchFn(this.config.rpcUrl, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data } }),
    });
    if (!res.ok) throw new ChainError(`node answered ${res.status}`);
    const json = (await res.json()) as {
      error?: { message?: string; data?: string };
      result?: { response?: { ResponseBase?: QueryBase } & QueryBase };
    };
    if (json.error) throw new ChainError(json.error.data || json.error.message || "query failed");
    const response = json.result?.response;
    const base = response?.ResponseBase ?? response;
    if (base?.Error) throw new ChainError(cleanError(base.Log || JSON.stringify(base.Error)));
    return base?.Data ? utf8.decode(base64ToBytes(base.Data)) : "";
  }

  async match(id: number): Promise<MatchView> {
    return readJSON(this, this.config.gamePath, `GetMatchJSON(${id})`);
  }

  async openMatches(): Promise<OpenMatch[]> {
    return readJSON(this, this.config.gamePath, "OpenMatchesJSON()");
  }

  async playerMatches(playerId: number): Promise<PlayerMatch[]> {
    return readJSON(this, this.config.gamePath, `PlayerMatchesJSON(${playerId})`);
  }

  /** The id of the player holding an address, or null. */
  async playerIdOf(address: string): Promise<number | null> {
    const values = qevalValues(await this.qeval(this.config.playersPath, `PlayerIDOf("${address}")`));
    const [id, found] = values;
    return found?.[0] === "true" && id ? Number(id[0]) : null;
  }
}

type Qeval = Pick<ChainReader, "qeval">;

/** Evaluates an expression that returns a string. */
export async function readString(reader: Qeval, pkgPath: string, expression: string): Promise<string> {
  return qevalString(await reader.qeval(pkgPath, expression));
}

/** Evaluates an expression that returns a JSON string, and parses it. */
export async function readJSON<T>(reader: Qeval, pkgPath: string, expression: string): Promise<T> {
  return JSON.parse(await readString(reader, pkgPath, expression)) as T;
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

/** Extracts the realm's panic message from a node error, if any. */
export function cleanError(message: string): string {
  const m = message.match(/(clickerwars|players): [^"\\\n]+/);
  if (m) return m[0];
  // The JS client reports a refused storage deposit only by its error type.
  if (/insufficient coins|abci\.StringError/.test(message)) {
    return "The chain refused the move: your GNOT probably can't cover the storage deposit it needs.";
  }
  return message;
}

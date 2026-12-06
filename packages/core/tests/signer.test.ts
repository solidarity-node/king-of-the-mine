import { MsgCall } from "@gnolang/gno-js-client";
import { type Provider, ResponseDeliverTx, Tx } from "@gnolang/tm2-js-client";
import { describe, expect, it } from "vitest";
import { base64ToBytes, bytesToBase64, utf8 } from "../src/base64.ts";
import { ChainError } from "../src/errors.ts";
import { KeySigner } from "../src/signer.ts";

// KeySigner against a node played by fakes: the JS client's provider gives
// the chain id and the account, and a fake fetch answers the gas simulation
// and the broadcast, the two requests KeySigner sends itself.

const privateKeyHex = "01".repeat(32);
const fees = { defaultGasWanted: 30_000_000, feePerGas: 0.001 };

/** The provider of a chain "test", where the account is new. */
const provider = {
  getStatus: async () => ({ node_info: { network: "test" } }),
  getAccount: async () => ({ BaseAccount: { account_number: "0", sequence: "0" } }),
  sendTransaction: async () => {
    // The node's message as the JS client reports it: its log, Go-quoted.
    throw new Error('Data: errors.FmtError{format:"players: the name \\"Bob\\" is taken", args:...');
  },
} as unknown as Provider;

const okBase = { Error: null, Data: null, Events: null, Log: "", Info: "" };

interface NodeOptions {
  /** The gas the simulated run used; or the realm's panic, when it fails. */
  simulation?: { gasUsed: number } | { panic: string };
  /** The realm's panic when the block runs the transaction. */
  deliverPanic?: string;
}

/** A node answering the gas simulation and the broadcast; it keeps the transactions it got, decoded. */
function fakeNode(options: NodeOptions = {}) {
  const simulated: Tx[] = [];
  const broadcast: Tx[] = [];
  const fetchFn = (async (_url: string, init: RequestInit) => {
    const request = JSON.parse(String(init.body)) as {
      method: string;
      params: { path?: string; data?: string; tx?: string };
    };
    let result: unknown;
    if (request.method === "abci_query" && request.params.path === ".app/simulate") {
      simulated.push(Tx.decode(base64ToBytes(request.params.data ?? "")));
      const simulation = options.simulation ?? { gasUsed: 2_000_000 };
      const run = ResponseDeliverTx.encode({
        gas_wanted: 0n,
        gas_used: "gasUsed" in simulation ? BigInt(simulation.gasUsed) : 500_000n,
        response_base:
          "panic" in simulation
            ? {
                error: { type_url: "/vm.VMError", value: new Uint8Array() },
                data: new Uint8Array(),
                events: [],
                log: `VM panic: ${simulation.panic}\nStacktrace: ...`,
                info: "",
              }
            : undefined,
      }).finish();
      result = { response: { ResponseBase: okBase, Value: bytesToBase64(run) } };
    } else if (request.method === "broadcast_tx_commit") {
      broadcast.push(Tx.decode(base64ToBytes(request.params.tx ?? "")));
      const deliverBase = options.deliverPanic
        ? { ...okBase, Error: { "@type": "/vm.VMError" }, Log: `VM panic: ${options.deliverPanic}` }
        : { ...okBase, Data: bytesToBase64(utf8.encode("(7 uint64)")) };
      result = {
        hash: "C0FFEE",
        height: "12",
        check_tx: { ResponseBase: okBase, GasWanted: "0", GasUsed: "0" },
        deliver_tx: { ResponseBase: deliverBase, GasWanted: "0", GasUsed: "2100000" },
      };
    } else {
      return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, error: { message: "unknown method" } }));
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result }));
  }) as typeof fetch;
  return { fetchFn, simulated, broadcast };
}

const signerOn = (node: ReturnType<typeof fakeNode>) =>
  KeySigner.create(privateKeyHex, "http://node", fees, { provider, fetchFn: node.fetchFn });

const calls = [
  { func: "SetName", args: ["Bob"] },
  { func: "CarryXP", args: ["g1x", "10"], pkgPath: "gno.land/r/other" },
];

describe("KeySigner", () => {
  it("sends several calls in one transaction, and reads the result", async () => {
    const node = fakeNode();
    const signer = await signerOn(node);
    const result = await signer.callMany("gno.land/r/players", calls);
    expect(result).toEqual({ hash: "C0FFEE", height: 12, data: "(7 uint64)", gasUsed: 2_100_000 });
    expect(node.simulated).toEqual([]);
    const [tx] = node.broadcast;
    const sent = tx!.messages.map((message) => MsgCall.decode(message.value));
    expect(sent.map((call) => [call.pkg_path, call.func, call.args])).toEqual([
      ["gno.land/r/players", "SetName", ["Bob"]],
      ["gno.land/r/other", "CarryXP", ["g1x", "10"]],
    ]);
    expect(sent[0]!.caller).toBe(await signer.address());
    // Without simulation: the gas of the fees, and its fee, rounded up.
    expect(tx!.fee).toEqual({ gas_wanted: 30_000_000n, gas_fee: "30000ugnot" });
    expect(tx!.signatures).toHaveLength(1);
  });

  it("asks the gas the simulation used, plus 10 % and 1 M", async () => {
    const node = fakeNode({ simulation: { gasUsed: 12_600_000 } });
    const signer = await signerOn(node);
    await signer.callMany("gno.land/r/players", calls, { gasWanted: 20_000_000, simulate: true });
    // The simulation may use twice the gas asked.
    expect(node.simulated[0]!.fee?.gas_wanted).toBe(40_000_000n);
    // 12.6 M × 110 % + 1 M, in integers: no rounding error of a double adds a unit.
    expect(node.broadcast[0]!.fee).toEqual({ gas_wanted: 14_860_000n, gas_fee: "14860ugnot" });
  });

  it("gives the realm's message when the simulation fails, and sends nothing", async () => {
    const node = fakeNode({ simulation: { panic: "game: invalid seat value" } });
    const signer = await signerOn(node);
    const sending = signer.callMany("gno.land/r/game", calls, { simulate: true });
    await expect(sending).rejects.toBeInstanceOf(ChainError);
    await expect(sending).rejects.toThrow("game: invalid seat value");
    expect(node.broadcast).toEqual([]);
  });

  it("gives the realm's message when the block refuses the transaction", async () => {
    const node = fakeNode({ deliverPanic: "players: this name is taken" });
    const signer = await signerOn(node);
    const sending = signer.callMany("gno.land/r/players", calls);
    await expect(sending).rejects.toBeInstanceOf(ChainError);
    await expect(sending).rejects.toThrow(new ChainError("players: this name is taken"));
  });

  it("gives the realm's message, unquoted, when the JS client's call fails", async () => {
    const signer = await signerOn(fakeNode());
    await expect(signer.call("gno.land/r/players", "SetName", ["Bob"])).rejects.toThrow(
      new ChainError('players: the name "Bob" is taken'),
    );
  });

  it("sends no coins with several calls", async () => {
    const signer = await signerOn(fakeNode());
    await expect(signer.callMany("gno.land/r/shop", calls, { sendUgnot: 5 })).rejects.toThrow(
      "callMany sends no coins",
    );
  });
});

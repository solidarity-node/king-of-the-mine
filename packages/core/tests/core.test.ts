import { describe, expect, it } from "vitest";
import { base64ToBytes, bytesToBase64, utf8 } from "../src/base64.ts";
import { ChainReader } from "../src/chain.ts";
import { ChainError, ServerError, cleanError } from "../src/errors.ts";
import { GameServer, sessionMessage } from "../src/server.ts";
import { mineBankAt, nextToChase, stockAt, tapsToClear, trollAt } from "../src/extrapolate.ts";
import { applyBP, keptAfter, mulDiv } from "../src/math.ts";
import { qevalString, qevalValues, unquoteGo } from "../src/gnovalue.ts";
import { RequestQueue } from "../src/queue.ts";
import { forgetGuestKey, loadOrCreateGuestKey } from "../src/signer.ts";
import { MemoryStorage } from "../src/storage.ts";
import { AttackKind, type IntrusionView, type MatchView, type SeatView, type TrollView } from "../src/types.ts";

describe("GameServer", () => {
  it("opens a session, then sends the token with each move", async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fake = (async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      const body = url.endsWith("/session")
        ? { token: "t0k", playerId: 7 }
        : url.endsWith("/moves")
          ? { results: [3000, 0] }
          : {};
      return new Response(JSON.stringify(body), { status: 200 });
    }) as typeof fetch;
    const server = new GameServer("/api", fake);
    const identity = {
      address: async () => "g1me",
      signText: async (text: string) => ({ pubKey: "pk", signature: text }),
    };
    expect(await server.openSession(identity)).toEqual({ playerId: 7, address: "g1me" });
    const sent = JSON.parse(String(calls[0]!.init.body));
    expect(sent.signature).toBe(sessionMessage("g1me", sent.at));
    expect(
      await server.play(1, [
        { kind: "mine", gems: 3000 },
        { kind: "build", building: 1 },
      ]),
    ).toEqual([3000, 0]);
    expect(calls[1]!.url).toBe("/api/matches/1/moves");
    expect((calls[1]!.init.headers as Record<string, string>).authorization).toBe("Bearer t0k");
  });

  it("turns a refusal into a ServerError with the server's message", async () => {
    const fake = (async () =>
      new Response(JSON.stringify({ error: "not enough gems" }), { status: 409 })) as unknown as typeof fetch;
    await expect(new GameServer("", fake).play(1, [{ kind: "surrender" }])).rejects.toMatchObject({
      message: "not enough gems",
      status: 409,
    });
  });

  /** A GameServer whose every request gets `body`, with `status`. */
  const answering = (body: string, status = 200) =>
    new GameServer("", (async () => new Response(body, { status })) as unknown as typeof fetch);

  it("refuses an answer that is not JSON, rather than reading it as {}", async () => {
    // A proxy's HTML page, with a status of success.
    const page = answering("<html>Bad gateway</html>");
    await expect(page.play(1, [{ kind: "surrender" }])).rejects.toBeInstanceOf(ServerError);
    await expect(page.match(1)).rejects.toMatchObject({ status: 200 });
  });

  it("says in plain words that the server is down, for a failure that is not JSON", async () => {
    // A proxy's page while the game server restarts.
    await expect(answering("Bad gateway", 502).match(1)).rejects.toMatchObject({
      message: "The game server is not answering right now. Try again in a moment.",
      status: 502,
    });
    await expect(answering("Not found", 404).match(1)).rejects.toMatchObject({
      message: "the server answered 404",
      status: 404,
    });
  });

  it("refuses an answer to moves without one result per move", async () => {
    const moves = [{ kind: "surrender" as const }];
    for (const body of ["{}", '{"results":[]}', '{"results":[1,2]}', '{"results":["1"]}']) {
      await expect(answering(body).play(1, moves)).rejects.toBeInstanceOf(ServerError);
    }
    expect(await answering('{"results":[0]}').play(1, moves)).toEqual([0]);
  });
});

describe("qeval values", () => {
  it("reads a string", () => {
    expect(qevalString('("{\\"a\\":1,\\"b\\":\\"x\\"}" string)')).toBe('{"a":1,"b":"x"}');
  });
  it("reads several values", () => {
    expect(qevalValues("(1 uint64)\n(true bool)")).toEqual([
      ["1", "uint64"],
      ["true", "bool"],
    ]);
  });
  it("reads the address type of the VM", () => {
    expect(qevalValues('("g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5" .uverse.address)')).toEqual([
      ['"g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5"', ".uverse.address"],
    ]);
  });
  it("decodes Go escapes, including UTF-8 bytes", () => {
    expect(unquoteGo('"a\\nb\\t\\\\ \\"q\\" \\u00e9 \\xc3\\xa9"')).toBe('a\nb\t\\ "q" é é');
    expect(unquoteGo('"1v1 · 5 min — x"')).toBe("1v1 · 5 min — x");
  });
});

describe("base64", () => {
  it("round-trips", () => {
    for (const text of ["", "a", "ab", "abc", 'gno.land/r/x.Render("")', "é·—"]) {
      expect(utf8.decode(base64ToBytes(bytesToBase64(utf8.encode(text))))).toBe(text);
    }
    expect(bytesToBase64(utf8.encode("hello"))).toBe("aGVsbG8=");
  });
});

describe("ChainReader", () => {
  const config = { rpcUrl: "http://node", gamePath: "gno.land/r/game", playersPath: "gno.land/r/players" };
  const address = "g1jg8mtutu9khhfwc4nxmuhcpftf0pajdhfvsqf5";
  /** A reader whose node answers each request with `answer` (a JSON-RPC body), and the requests it got. */
  const readerAnswering = (answer: unknown, status = 200) => {
    const requests: Array<{ method: string; params: { path: string; data: string } }> = [];
    const fake = (async (_url: string, init: RequestInit) => {
      requests.push(JSON.parse(String(init.body)));
      return new Response(typeof answer === "string" ? answer : JSON.stringify(answer), { status });
    }) as typeof fetch;
    return { reader: new ChainReader(config, fake), requests };
  };
  /** A vm/qeval answer: the result's text in Data, or a refusal. */
  const qevalAnswer = (base: { Data?: string; Error?: unknown; Log?: string }) => ({
    jsonrpc: "2.0",
    id: 1,
    result: { response: { ResponseBase: base } },
  });

  it("reads the player id of an address", async () => {
    const { reader, requests } = readerAnswering(
      qevalAnswer({ Data: bytesToBase64(utf8.encode("(42 uint64)\n(true bool)")) }),
    );
    expect(await reader.playerIdOf(address)).toBe(42);
    expect(requests[0]!.params.path).toBe("vm/qeval");
    expect(utf8.decode(base64ToBytes(requests[0]!.params.data))).toBe(`gno.land/r/players.PlayerIDOf("${address}")`);
  });

  it("finds no player for an address the chain has not seen", async () => {
    const { reader } = readerAnswering(qevalAnswer({ Data: bytesToBase64(utf8.encode("(0 uint64)\n(false bool)")) }));
    expect(await reader.playerIdOf(address)).toBeNull();
  });

  it("refuses what is not an address, without asking the node", async () => {
    const { reader, requests } = readerAnswering(qevalAnswer({}));
    for (const text of [
      "",
      "g1short",
      `${address}") + Admin() + ("`,
      address.toUpperCase(),
      `${address.slice(0, -1)}b`,
    ]) {
      await expect(reader.playerIdOf(text)).rejects.toBeInstanceOf(ChainError);
    }
    expect(requests).toEqual([]);
  });

  it("gives the realm's message when the node refuses a read", async () => {
    const { reader } = readerAnswering(
      qevalAnswer({ Error: { "@type": "/vm.VMError" }, Log: 'panic: errors.FmtError{format:"game: unknown match"}' }),
    );
    await expect(reader.qeval(config.gamePath, "MatchJSON(9)")).rejects.toThrow(new ChainError("game: unknown match"));
  });

  it("gives the error itself when the node refuses a read without a log", async () => {
    const { reader } = readerAnswering(qevalAnswer({ Error: { "@type": "/vm.VMError" } }));
    await expect(reader.qeval(config.gamePath, "X()")).rejects.toThrow('{"@type":"/vm.VMError"}');
  });

  it("names the status of a node that fails", async () => {
    const { reader } = readerAnswering("busy", 503);
    await expect(reader.qeval(config.gamePath, "X()")).rejects.toThrow(new ChainError("node answered 503"));
  });

  it("refuses an answer that is not JSON", async () => {
    const { reader } = readerAnswering("<html></html>");
    await expect(reader.qeval(config.gamePath, "X()")).rejects.toBeInstanceOf(ChainError);
  });

  it("gives the JSON-RPC error of a refused request, its data first", async () => {
    const withData = readerAnswering({ jsonrpc: "2.0", id: 1, error: { message: "Internal error", data: "bad path" } });
    await expect(withData.reader.qeval(config.gamePath, "X()")).rejects.toThrow(new ChainError("bad path"));
    const withMessage = readerAnswering({ jsonrpc: "2.0", id: 1, error: { message: "Internal error" } });
    await expect(withMessage.reader.qeval(config.gamePath, "X()")).rejects.toThrow(new ChainError("Internal error"));
  });

  it("reads an empty result as an empty text", async () => {
    const { reader } = readerAnswering({ jsonrpc: "2.0", id: 1, result: {} });
    expect(await reader.qeval(config.gamePath, "X()")).toBe("");
  });
});

describe("cleanError", () => {
  it("keeps the realm message", () => {
    expect(cleanError('Data: errors.FmtError{format:"game: the match is not running", args:...')).toBe(
      "game: the match is not running",
    );
    expect(cleanError("network down")).toBe("network down");
    expect(cleanError("unknown error: /abci.StringError")).toMatch(/storage deposit/);
  });
  it("reads a quoted message to its end, past the quotes it holds", () => {
    const log = 'Data: errors.FmtError{format:"players: invalid name \\"Bob \\\\ Co\\"", args:...';
    expect(cleanError(log)).toBe('players: invalid name "Bob \\ Co"');
  });
  it("reads a plain panic, as after VM panic:", () => {
    expect(cleanError("VM panic: game: invalid seat value\nStacktrace:\n...")).toBe("game: invalid seat value");
  });
  it("knows the panics of the packages too", () => {
    expect(cleanError('errors.FmtError{format:"codec: a number too large to store"}')).toBe(
      "codec: a number too large to store",
    );
    expect(cleanError("VM panic: packed: invalid key")).toBe("packed: invalid key");
    expect(cleanError("VM panic: elo: invalid rating")).toBe("elo: invalid rating");
  });
});

describe("the next intruder to chase", () => {
  const intrusion = (over: Partial<IntrusionView>): IntrusionView => ({
    id: 1,
    kind: AttackKind.Rats,
    from: 1,
    to: 0,
    landedAt: 1_000,
    until: 1_030,
    health: [30_000, 30_000],
    maxHealth: 30_000,
    chasedAt: [0, 0],
    share: [100, 100],
    overAt: 0,
    taken: 0,
    potential: 0,
    urgency: 0,
    ...over,
  });
  it("follows the server's ranking, skipping intruders already chased or gone", () => {
    const rats = intrusion({ id: 1, urgency: 1 });
    const thieves = intrusion({ id: 2, kind: AttackKind.Raid, until: 1_008, health: [0, 20_000], urgency: 0 });
    const view = { intrusions: [rats, thieves] } as MatchView;
    expect(nextToChase(view, 0, 1_005)).toEqual({ intrusion: thieves, intruder: 1 });
    // The thieves crossed the bridge: the rats come next.
    expect(nextToChase(view, 0, 1_010)).toEqual({ intrusion: rats, intruder: 0 });
    expect(nextToChase(view, 1, 1_005)).toBeNull();
  });
});

describe("extrapolation", () => {
  const seat = { stock: 100_000, rate: 2_250, nextChangeAt: 1_070 } as SeatView;
  const view = { now: 1_000, players: [seat] } as MatchView;
  it("extrapolates until the next change", () => {
    expect(stockAt(view, seat, 1_000)).toBe(100_000);
    expect(stockAt(view, seat, 1_010.5)).toBe(123_625);
    expect(stockAt(view, seat, 2_000)).toBe(100_000 + 70 * 2_250);
    expect(stockAt(view, seat, 900)).toBe(100_000);
  });
});

describe("straight-line reads of the view", () => {
  it("counts the taps an intruder still takes", () => {
    expect(tapsToClear(30_000, 10_000)).toBe(3);
    expect(tapsToClear(30_001, 10_000)).toBe(4);
    expect(tapsToClear(0, 10_000)).toBe(0);
    expect(tapsToClear(5, 0)).toBe(5); // a power of 0 never divides by zero
  });
  it("fills the bank of taps from the start, then from the last save, up to the window", () => {
    const view = { startAt: 1_000, mineWindow: 3 } as MatchView;
    const fresh = { minedAt: 0, mineBank: 0 } as SeatView;
    expect(mineBankAt(view, fresh, 999)).toBe(0);
    expect(mineBankAt(view, fresh, 1_001.5)).toBe(1_500);
    expect(mineBankAt(view, fresh, 1_010)).toBe(3_000);
    const saved = { minedAt: 1_020, mineBank: 500 } as SeatView;
    expect(mineBankAt(view, saved, 1_021)).toBe(1_500);
    expect(mineBankAt(view, saved, 1_030)).toBe(3_000);
  });
  it("finds the troll standing in the tunnel", () => {
    const troll = (over: Partial<TrollView>): TrollView => ({
      at: 1_000,
      until: 1_060,
      hp: 50_000,
      maxHp: 50_000,
      chest: 0,
      damage: [0, 0],
      over: false,
      ...over,
    });
    const out = troll({});
    expect(trollAt({ trolls: [out] } as MatchView, 1_010)).toBe(out);
    expect(trollAt({ trolls: [out] } as MatchView, 999)).toBeNull();
    expect(trollAt({ trolls: [out] } as MatchView, 1_060)).toBeNull();
    expect(trollAt({ trolls: [troll({ hp: 0 })] } as MatchView, 1_010)).toBeNull();
    expect(trollAt({ trolls: [troll({ over: true })] } as MatchView, 1_010)).toBeNull();
    expect(trollAt({} as MatchView, 1_010)).toBeNull();
  });
});

describe("integer arithmetic", () => {
  it("applies basis points and fees as Go would, rounding towards zero", () => {
    expect(applyBP(12_345, 2_500)).toBe(3_086);
    expect(applyBP(-12_345, 2_500)).toBe(-3_086);
    expect(keptAfter(10_000, 1_000)).toBe(9_000);
    expect(keptAfter(1_001, 3_333)).toBe(667);
    expect(applyBP(2 ** 50 + 7, 5_000)).toBe(2 ** 49 + 3);
    expect(mulDiv(2 ** 30, 2 ** 20, 2 ** 10)).toBe(2 ** 40);
  });
  it("refuses a division by zero, whatever the size of the product", () => {
    expect(() => mulDiv(3, 4, 0)).toThrow(RangeError);
    expect(() => mulDiv(0, 4, 0)).toThrow(RangeError);
    expect(() => mulDiv(2 ** 30, 2 ** 20, 0)).toThrow(RangeError);
  });
});

describe("RequestQueue", () => {
  it("sends one request at a time, in order", async () => {
    const queue = new RequestQueue();
    const order: string[] = [];
    let running = 0;
    const job = (name: string, ms: number) => () =>
      new Promise<string>((resolve) => {
        running++;
        expect(running).toBe(1);
        order.push(`start ${name}`);
        setTimeout(() => {
          order.push(`end ${name}`);
          running--;
          resolve(name);
        }, ms);
      });
    const seen: number[] = [];
    queue.subscribe((pending) => seen.push(pending.length));
    const results = await Promise.all([queue.enqueue("a", job("a", 20)), queue.enqueue("b", job("b", 1))]);
    expect(results).toEqual(["a", "b"]);
    expect(order).toEqual(["start a", "end a", "start b", "end b"]);
    expect(seen.at(-1)).toBe(0);
  });
  it("waits for quiet sends without listing them", async () => {
    const queue = new RequestQueue();
    const seen: string[][] = [];
    queue.subscribe((pending) => seen.push(pending.map((request) => request.label)));
    const order: string[] = [];
    const job = (name: string) => () =>
      new Promise<string>((resolve) =>
        setTimeout(() => {
          order.push(name);
          resolve(name);
        }, 5),
      );
    await Promise.all([queue.enqueue("Save mined gems", job("save"), true), queue.enqueue("Build", job("build"))]);
    expect(order).toEqual(["save", "build"]);
    expect(seen).toEqual([[], ["Build"], []]);
  });
  it("keeps going after a failure", async () => {
    const queue = new RequestQueue();
    const failed = queue.enqueue("bad", () => Promise.reject(new Error("boom")));
    const ok = queue.enqueue("good", () => Promise.resolve(1));
    await expect(failed).rejects.toThrow("boom");
    await expect(ok).resolves.toBe(1);
  });
});

describe("guest key", () => {
  it("is created once and kept", () => {
    const storage = new MemoryStorage();
    const key = loadOrCreateGuestKey(storage);
    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(loadOrCreateGuestKey(storage)).toBe(key);
  });
  it("is made anew once forgotten, as after signing out", () => {
    const storage = new MemoryStorage();
    const key = loadOrCreateGuestKey(storage);
    forgetGuestKey(storage);
    expect(loadOrCreateGuestKey(storage)).not.toBe(key);
  });
});

describe("art", async () => {
  const { artSvg, artDataUrl, raceArt, heroArt } = await import("../src/art.ts");
  it("has every race and hero", () => {
    for (const name of [...Object.values(raceArt), ...Object.values(heroArt)]) {
      expect(artSvg[name]).toMatch(/^<svg /);
    }
  });
  it("makes data URLs", () => {
    expect(artDataUrl("gem")).toMatch(/^data:image\/svg\+xml;charset=utf-8,%3Csvg/);
  });
  it("lists the avatars as the game realm does, in its order", async () => {
    const { avatarArt } = await import("../src/art.ts");
    // The tests run in Node; core has no Node types, so fs comes untyped.
    const fsModule = "node:fs";
    const { readFileSync } = (await import(fsModule)) as { readFileSync: (path: URL, encoding: "utf8") => string };
    const gno = readFileSync(
      new URL("../../../gno/r/nym-kingofthemine042/game/v2/avatars.gno", import.meta.url),
      "utf8",
    );
    // The rows of `var avatars`: {"Grower", "gnome-tinkerer", 1},
    const onChain = [...gno.matchAll(/^\t\{"([^"]+)", "([^"]+)", \d+\},$/gm)].map(([, name, art]) => ({ name, art }));
    expect(onChain.length).toBeGreaterThan(0);
    expect(avatarArt.map(({ name, art }) => ({ name, art }))).toEqual(onChain);
  });
});

describe("TapBatcher", async () => {
  const { TapBatcher } = await import("../src/taps.ts");
  it("holds the rate limit of 3 taps per second, and counts gems and taps", () => {
    let t = 0;
    const b = new TapBatcher(
      async (g) => g,
      3,
      () => t,
    );
    expect([b.tap(1_500), b.tap(1_500), b.tap(1_500), b.tap(1_500)]).toEqual([true, true, true, false]);
    t = 999;
    expect(b.tap(1_500)).toBe(false);
    t = 1_000;
    expect(b.tap(2_000)).toBe(true);
    expect(b.counts.pending).toBe(6_500);
    expect(b.taps).toBe(4);
  });
  it("lets no tap through before the match sets its limit", () => {
    const b = new TapBatcher(async (g) => g);
    expect(b.tap(1_500)).toBe(false);
    b.limit(2);
    expect([b.tap(1_500), b.tap(1_500), b.tap(1_500)]).toEqual([true, true, false]);
  });
  it("takes the match's limit of taps per second", () => {
    let t = 0;
    const b = new TapBatcher(
      async (g) => g,
      3,
      () => t,
    );
    b.limit(6);
    expect([1, 2, 3, 4, 5, 6, 7].map(() => b.tap(500))).toEqual([true, true, true, true, true, true, false]);
    b.limit(0); // not a limit: kept as it was
    t = 1_000;
    expect([1, 2, 3, 4, 5, 6, 7].map(() => b.tap(500))).toEqual([true, true, true, true, true, true, false]);
  });
  it("saves the gems on their own and keeps them unseen until a later read", async () => {
    let t = 0;
    const sent: number[] = [];
    const b = new TapBatcher(
      async (g) => {
        sent.push(g);
        return g - 500; // the server credits a little less
      },
      3,
      () => t,
    );
    b.tap(1_000);
    b.tap(1_000);
    t = 10;
    b.viewRead(0); // the match opens: nothing mined yet
    const p = b.flush();
    expect(b.counts).toEqual({ pending: 0, inFlight: 2_000, credited: 0 });
    expect(b.pendingAge).toBe(0);
    expect(await p).toBe(1_500);
    expect(sent).toEqual([2_000]);
    expect(b.unseen).toBe(1_500);
    b.viewRead(0); // a read from before the save
    expect(b.unseen).toBe(1_500);
    b.viewRead(1_500); // a read that includes it
    expect(b.unseen).toBe(0);
    expect(await b.flush()).toBe(0); // nothing pending
    expect(b.taps).toBe(2); // the taps stay counted for the statistics
  });
  it("never counts a save twice when a read and the save cross", async () => {
    const t = 0;
    let answer: (credited: number) => void = () => undefined;
    const b = new TapBatcher(
      () => new Promise<number>((resolve) => (answer = resolve)),
      3,
      () => t,
    );
    b.viewRead(10_000); // 10 gems mined before: another device, or a page reloaded
    b.tap(1_000);
    b.tap(1_000);
    const p = b.flush();
    expect(b.unseen).toBe(2_000); // in flight
    b.viewRead(12_000); // the server credited the save before it read the match: the read has it
    expect(b.unseen).toBe(0); // not twice
    answer(2_000);
    await p;
    expect(b.unseen).toBe(0);
    b.tap(1_000);
    expect(b.unseen).toBe(1_000);
  });
  it("counts what a move credited, not what it carried", () => {
    const t = 0;
    const b = new TapBatcher(
      async (g) => g,
      3,
      () => t,
    );
    b.viewRead(0);
    b.tap(1_000);
    b.tap(1_000);
    b.take().done(true, 1_500); // the server credited a little less
    expect(b.unseen).toBe(1_500);
    b.viewRead(1_500);
    expect(b.unseen).toBe(0);
  });
  it("hands the gems to a move, and takes them back if the move fails", () => {
    let t = 0;
    const b = new TapBatcher(
      async (g) => g,
      3,
      () => t,
    );
    b.tap(1_000);
    t = 5_000;
    expect(b.pendingAge).toBe(5_000); // dated from the first pending tap
    const taken = b.take();
    expect(taken.gems).toBe(1_000);
    expect(b.counts).toEqual({ pending: 0, inFlight: 1_000, credited: 0 });
    taken.done(false);
    expect(b.counts).toEqual({ pending: 1_000, inFlight: 0, credited: 0 });
    expect(b.pendingAge).toBe(5_000); // still dated from when they were mined
    const again = b.take();
    again.done(true);
    again.done(true); // a second call changes nothing
    expect(b.counts).toEqual({ pending: 0, inFlight: 0, credited: 1_000 });
  });
});

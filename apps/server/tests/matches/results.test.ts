import { afterEach, describe, expect, test, vi } from "vitest";
import { type CallResult, Format, Length, MemoryStorage, Race } from "@kingofthemine/core";
import type { ChainReads, KeyQueue, RealmSigner } from "../../src/chain/serverKey.ts";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games } from "../../src/game/games.ts";
import { Profiles } from "../../src/players/profiles.ts";
import { ResultRecorder, field } from "../../src/matches/results.ts";

afterEach(() => vi.useRealTimers());

/** A server key connected to the chain, which signs with `signer`. */
const keyOf = (signer: RealmSigner): KeyQueue => ({
  connected: true,
  send: (_label, work) => work(signer),
});

/** A transaction that went through, using `gasUsed`. */
const called = (gasUsed: number): CallResult => ({ hash: "", height: 1, data: "", gasUsed });

/** A signer that must not be used. */
const unused: RealmSigner = {
  callMany: async () => {
    throw new Error("nothing should go on chain");
  },
};

const paths = { gamePath: "gno.land/r/test/game/v1", playersPath: "gno.land/r/test/players" };

describe("results", () => {
  test("nothing goes to the chain until it answers", async () => {
    let now = 1_000_000;
    const games = new Games(new MemoryGameStore(), () => now);
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    games.markOnChain(id);
    now += 400;
    games.sweep();
    let sends = 0;
    const serverKey: KeyQueue = {
      connected: false,
      send: (_label, work) => {
        sends++;
        return work(unused);
      },
    };
    const reader: ChainReads = { config: paths, playerIdOf: async () => null, qeval: async () => "" };
    await new ResultRecorder({ games, reader, serverKey, gasWanted: () => 10_000_000 }).send();
    expect(sends).toBe(0);
    expect(games.toRecord().map((match) => match.id)).toEqual([id]);
  });

  test("a result that runs out of gas goes again with twice the gas, then four times", async () => {
    vi.useFakeTimers();
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const profiles = new Profiles(new MemoryStorage(), (address) => address);
    games.onSettle = (match) => profiles.countExperience(match);
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    games.markOnChain(id);
    now += 400; // countdown, 4 minutes of play, and the grace for the last gems
    expect(games.sweep()).toEqual([id]);
    const xp = games.match(id).seats.map((seat) => seat.xp);

    const asked: number[] = [];
    const signer = {
      callMany: async (_path: string, _calls: unknown, options: { gasWanted: number }) => {
        asked.push(options.gasWanted);
        if (options.gasWanted < 40_000_000) throw new Error("out of gas");
        return called(35_000_000);
      },
    } satisfies RealmSigner;
    const result = JSON.stringify({
      ranked: false,
      players: [
        { playerId: 1, eloDelta: 0, xp: 40 },
        { playerId: 1, eloDelta: 0, xp: 60 },
      ],
    });
    const reader = {
      config: paths,
      playerIdOf: async () => 1, // both players are known: no marks
      qeval: async () => `(${JSON.stringify(result)} string)`,
    } satisfies ChainReads;
    const recorder = new ResultRecorder({ games, reader, serverKey: keyOf(signer), gasWanted: () => 10_000_000 });

    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await recorder.send();
    vi.advanceTimersByTime(10_000);
    await recorder.send();
    vi.advanceTimersByTime(20_000);
    await recorder.send();
    expect(asked).toEqual([10_000_000, 20_000_000, 40_000_000]);
    expect(games.toRecord()).toEqual([]);
    // The experience is the server's count, not the chain's.
    expect(games.view(id).summary?.map((line) => line.xp)).toEqual(xp);
    expect(xp.every((gained) => gained! > 0)).toBe(true);
  });

  test("the keys of email accounts are bound with their first result; a new account gets one player", async () => {
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    // Two devices of a new account (frank), and one of an account whose player is 5 (alice).
    const id = games.create("frank-phone", Format.Teams, Length.Short, Race.Gnome);
    games.join(id, "frank-laptop", Race.Gnome, 0);
    games.join(id, "alice-key", Race.Goblin, 1);
    games.join(id, "guest-key", Race.Goblin, 1);
    games.markOnChain(id); // a guest seat stays off chain even so
    now += 400;
    expect(games.sweep()).toEqual([id]);

    const owner = new Map<string, number>();
    const pending = new Map([
      ["frank-phone", { email: "frank@example.com", chainPlayerId: 0, chainAddress: "", home: "frank-phone" }],
      ["frank-laptop", { email: "frank@example.com", chainPlayerId: 0, chainAddress: "", home: "frank-phone" }],
      ["alice-key", { email: "alice@example.com", chainPlayerId: 5, chainAddress: "alice-old", home: "alice-old" }],
    ]);
    const accounts = {
      pendingOf: (address: string) => pending.get(address) ?? null,
      bound: (address: string, playerId: number) => {
        const key = pending.get(address);
        if (!key) return;
        for (const other of pending.values()) {
          if (other.email === key.email && other.chainPlayerId === 0) other.chainPlayerId = playerId;
        }
        pending.delete(address);
      },
    };
    const txs: Array<Array<{ pkgPath?: string; func: string; args: string[] }>> = [];
    const signer = {
      callMany: async (_path: string, calls: Array<{ func: string; args: string[] }>) => {
        txs.push(calls);
        for (const call of calls) {
          if (call.func === "BindAddress") owner.set(call.args[1]!, call.args[0] === "0" ? 9 : Number(call.args[0]));
        }
        return called(1);
      },
    } satisfies RealmSigner;
    const reader = {
      config: paths,
      playerIdOf: async (address: string) => owner.get(address) ?? null,
      qeval: async (_path: string, expr: string) => {
        if (expr.startsWith("MarkOf")) return "(0 gno.land/r/test/players.Mark)";
        const players = [9, 9, 5, 12].map((playerId) => ({ playerId, eloDelta: 0, xp: 40 }));
        return `(${JSON.stringify(JSON.stringify({ ranked: false, players }))} string)`;
      },
    } satisfies ChainReads;
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await new ResultRecorder({ games, reader, serverKey: keyOf(signer), gasWanted: () => 10_000_000, accounts }).send();

    const names = (calls: (typeof txs)[number]) =>
      calls.map((call) => `${call.func}(${call.args.slice(0, 2).join(",")})`);
    // Frank's player is made first with one key, so that both keys join it.
    expect(names(txs[0]!)).toEqual(["MarkGuest(frank-phone)", "BindAddress(0,frank-phone)"]);
    // The guest stays off chain: no mark, and a seat named "guest".
    expect(names(txs[1]!).slice(0, 4)).toEqual([
      "MarkGuest(frank-laptop)",
      "BindAddress(9,frank-laptop)",
      "MarkGuest(alice-key)",
      "BindAddress(5,alice-key)",
    ]);
    const record = txs[1]!.at(-1)!;
    expect(record.func).toBe("RecordMatch");
    expect(record.args[7]).toContain(field("guest"));
    expect(record.args[7]).not.toContain("guest-key");
    expect(pending.size).toBe(0);
  });

  test("a match that is not ranked stays on the server: its result is final at once", async () => {
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const profiles = new Profiles(new MemoryStorage(), (address) => address);
    games.onSettle = (match) => profiles.countExperience(match);
    games.player("flint", true, "Flint (bot)");
    const id = games.create("ana", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "flint", Race.Goblin);
    now += 400;
    games.sweep();
    expect(games.toRecord()).toEqual([]);
    const reader: ChainReads = { config: paths, playerIdOf: async () => 3, qeval: async () => "" };
    await new ResultRecorder({ games, reader, serverKey: keyOf(unused), gasWanted: () => 10_000_000 }).send();
    const view = games.view(id);
    expect(view).toMatchObject({ recorded: true, ranked: false });
    expect(view.onChain).toBeUndefined();
    expect(view.summary?.[0]?.xp).toBe(profiles.get("ana").xp);
    expect(profiles.get("ana").xp).toBeGreaterThan(0);
  });

  test("the experience gained off chain goes with the player's next result on chain", async () => {
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const profiles = new Profiles(new MemoryStorage(), (address) => address);
    games.onSettle = (match) => profiles.countExperience(match);
    const duel = (ranked: boolean) => {
      const id = games.create("ana", Format.Duel, Length.Short, Race.Gnome);
      games.join(id, "bob", Race.Goblin);
      if (ranked) games.markOnChain(id);
      now += 400;
      games.sweep();
      return id;
    };
    const idOf: Record<string, number> = { ana: 3, bob: 4 };
    const chain: Record<number, number> = { 3: 0, 4: 0 }; // the experience on chain
    const txs: Array<Array<{ func: string; args: string[] }>> = [];
    const signer = {
      callMany: async (
        _path: string,
        calls: Array<{ func: string; args: string[] }>,
        options: { simulate?: boolean },
      ) => {
        expect(options.simulate).toBe(true);
        txs.push(calls);
        for (const call of calls) {
          if (call.func === "CarryXP") chain[idOf[call.args[0]!]!]! += Number(call.args[1]);
          if (call.func === "RecordMatch") {
            for (const seat of games.match(Number(call.args[0])).seats) chain[idOf[seat.address]!]! += seat.xp ?? 0;
          }
        }
        return called(1);
      },
    } satisfies RealmSigner;
    const reader = {
      config: paths,
      playerIdOf: async (address: string) => idOf[address] ?? null,
      qeval: async (_path: string, expr: string) => {
        const profile = /^ProfileJSON\((\d+)\)$/.exec(expr);
        const json = profile
          ? { playerId: Number(profile[1]), xp: chain[Number(profile[1])] }
          : {
              ranked: true,
              players: [
                { playerId: 3, eloDelta: 16, xp: 0 },
                { playerId: 4, eloDelta: -16, xp: 0 },
              ],
            };
        return `(${JSON.stringify(JSON.stringify(json))} string)`;
      },
    } satisfies ChainReads;
    const recorder = new ResultRecorder({
      games,
      reader,
      serverKey: keyOf(signer),
      gasWanted: () => 10_000_000,
      carry: profiles,
    });
    vi.spyOn(console, "log").mockImplementation(() => undefined);

    // A match with a friend: on the server only.
    duel(false);
    await recorder.send();
    expect(txs).toEqual([]);
    const offChain = [profiles.get("ana").xp, profiles.get("bob").xp];
    expect(offChain.every((gained) => gained > 0)).toBe(true);

    // The next ranked match carries it first, so that the realm sees their levels.
    duel(true);
    await recorder.send();
    expect(txs[0]!.map((call) => `${call.func}(${call.args[0]})`)).toEqual([
      "CarryXP(ana)",
      "CarryXP(bob)",
      expect.stringMatching(/^RecordMatch/),
    ]);
    expect(txs[0]!.slice(0, 2).map((call) => Number(call.args[1]))).toEqual(offChain);
    expect(chain).toEqual({ 3: profiles.get("ana").xp, 4: profiles.get("bob").xp });

    // Nothing left to carry.
    duel(true);
    await recorder.send();
    expect(txs[1]!.map((call) => call.func)).toEqual(["RecordMatch"]);
    expect(chain).toEqual({ 3: profiles.get("ana").xp, 4: profiles.get("bob").xp });
  });

  test("a key of a wallet signed in off chain is named by its wallet, whose player the chain makes then", async () => {
    let now = 1_000_000;
    const games = new Games(new MemoryGameStore(), () => now);
    const profiles = new Profiles(new MemoryStorage(), (address) => address);
    games.onSettle = (match) => profiles.countExperience(match);
    // ana-phone plays for the wallet ana-wallet, which the chain does not know yet; bob is player 4.
    games.chainAddressOf = (address) => (address === "ana-phone" ? "ana-wallet" : address);
    const duel = (ranked: boolean) => {
      const id = games.create("ana-phone", Format.Duel, Length.Short, Race.Gnome);
      games.join(id, "bob", Race.Goblin);
      if (ranked) games.markOnChain(id);
      now += 400;
      games.sweep();
    };
    const idOf: Record<string, number> = { bob: 4 };
    const txs: Array<Array<{ func: string; args: string[] }>> = [];
    const signer = {
      callMany: async (_path: string, calls: Array<{ func: string; args: string[] }>) => {
        txs.push(calls);
        // CarryXP and RecordMatch make the player of an address the chain does not know.
        for (const call of calls) if (call.func === "CarryXP") idOf[call.args[0]!] ??= 7;
        return called(1);
      },
    } satisfies RealmSigner;
    const reader = {
      config: paths,
      playerIdOf: async (address: string) => idOf[address] ?? null,
      qeval: async (_path: string, expr: string) => {
        const json = expr.startsWith("ProfileJSON")
          ? { xp: 0 }
          : {
              ranked: true,
              players: [
                { playerId: 7, eloDelta: 16, xp: 0 },
                { playerId: 4, eloDelta: -16, xp: 0 },
              ],
            };
        return `(${JSON.stringify(JSON.stringify(json))} string)`;
      },
    } satisfies ChainReads;
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    const recorder = new ResultRecorder({
      games,
      reader,
      serverKey: keyOf(signer),
      gasWanted: () => 10_000_000,
      carry: profiles,
    });

    duel(false); // with a friend: on the server only
    await recorder.send();
    duel(true);
    await recorder.send();
    // No mark and no bind: the key stays on the server; the wallet is the seat.
    expect(txs[0]!.map((call) => `${call.func}(${call.args[0]})`)).toEqual([
      "CarryXP(ana-wallet)",
      "CarryXP(bob)",
      expect.stringMatching(/^RecordMatch/),
    ]);
    const record = txs[0]!.at(-1)!;
    expect(record.args[7]).toContain(field("ana-wallet"));
    expect(record.args[7]).not.toContain("ana-phone");
  });

  test("a result that failed is not carried by the next one: its experience goes once", async () => {
    vi.useFakeTimers();
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const profiles = new Profiles(new MemoryStorage(), (address) => address);
    games.onSettle = (match) => profiles.countExperience(match);
    const duel = () => {
      const id = games.create("ana", Format.Duel, Length.Short, Race.Gnome);
      games.join(id, "bob", Race.Goblin);
      games.markOnChain(id);
      now += 400;
      games.sweep();
      return id;
    };
    const first = duel();
    duel();
    const idOf: Record<string, number> = { ana: 3, bob: 4 };
    const chain: Record<number, number> = { 3: 0, 4: 0 };
    let refuse = true; // the first result fails once
    const txs: Array<Array<{ func: string; args: string[] }>> = [];
    const signer = {
      callMany: async (_path: string, calls: Array<{ func: string; args: string[] }>) => {
        if (refuse && calls.some((call) => call.func === "RecordMatch" && call.args[0] === String(first))) {
          throw new Error("the node said no");
        }
        txs.push(calls);
        for (const call of calls) {
          if (call.func === "CarryXP") chain[idOf[call.args[0]!]!]! += Number(call.args[1]);
          if (call.func === "RecordMatch") {
            for (const seat of games.match(Number(call.args[0])).seats) chain[idOf[seat.address]!]! += seat.xp ?? 0;
          }
        }
        return called(1);
      },
    } satisfies RealmSigner;
    const reader = {
      config: paths,
      playerIdOf: async (address: string) => idOf[address] ?? null,
      qeval: async (_path: string, expr: string) => {
        const profile = /^ProfileJSON\((\d+)\)$/.exec(expr);
        const json = profile
          ? { xp: chain[Number(profile[1])] }
          : {
              ranked: true,
              players: [
                { playerId: 3, eloDelta: 16, xp: 0 },
                { playerId: 4, eloDelta: -16, xp: 0 },
              ],
            };
        return `(${JSON.stringify(JSON.stringify(json))} string)`;
      },
    } satisfies ChainReads;
    const recorder = new ResultRecorder({
      games,
      reader,
      serverKey: keyOf(signer),
      gasWanted: () => 10_000_000,
      carry: profiles,
    });
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);

    await recorder.send(); // the first fails, the second goes without the first one's experience
    expect(txs.map((tx) => tx.map((call) => call.func))).toEqual([["RecordMatch"]]);
    refuse = false;
    vi.advanceTimersByTime(10_000);
    await recorder.send();
    expect(txs.map((tx) => tx.map((call) => call.func))).toEqual([["RecordMatch"], ["RecordMatch"]]);
    expect(chain).toEqual({ 3: profiles.get("ana").xp, 4: profiles.get("bob").xp });
  });

  test("a seat whose key left its player during the match goes to the player noted when the lobby filled", async () => {
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob-key", Race.Goblin);
    games.markOnChain(id);
    games.freezeChainId(id, "alice", 3);
    games.freezeChainId(id, "bob-key", 4);
    now += 400;
    games.sweep();
    const txs: Array<Array<{ func: string; args: string[] }>> = [];
    const signer = {
      callMany: async (_path: string, calls: Array<{ func: string; args: string[] }>) => {
        txs.push(calls);
        return called(1);
      },
    } satisfies RealmSigner;
    const reader = {
      config: paths,
      // Bob's wallet detached his key during the match.
      playerIdOf: async (address: string) => (address === "alice" ? 3 : null),
      qeval: async () =>
        `(${JSON.stringify(
          JSON.stringify({
            ranked: true,
            players: [
              { playerId: 3, eloDelta: 16, xp: 0 },
              { playerId: 4, eloDelta: -16, xp: 0 },
            ],
          }),
        )} string)`,
    } satisfies ChainReads;
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    await new ResultRecorder({ games, reader, serverKey: keyOf(signer), gasWanted: () => 10_000_000 }).send();
    const record = txs[0]!.at(-1)!;
    expect(txs[0]!.map((call) => call.func)).toEqual(["RecordMatch"]);
    expect(record.args[7]).toContain(field("alice"));
    expect(record.args[7]).toContain(field("#4"));
    expect(record.args[7]).not.toContain("bob-key");
    expect(games.view(id).summary?.map((line) => line.eloDelta)).toEqual([16, -16]);
  });

  test("a seat is six fields, each its length then its value", () => {
    expect(field("guest")).toBe("5guest");
    expect(field("160")).toBe("3160");
    expect(field("g1s6pnykcctrpczerpsrpr5k99637fnyp4mlg5ck")).toBe("Xg1s6pnykcctrpczerpsrpr5k99637fnyp4mlg5ck");
  });
});

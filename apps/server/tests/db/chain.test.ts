// The server's data when it moves to another chain: the player numbers of the
// old chain are forgotten, the keys' progress and the accounts stay. Runs when
// DATABASE_URL is set (`make test` starts the database), in a schema of its
// own, dropped after.

import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { openDb } from "../../src/db/pg.ts";
import { openStorage, type Storage } from "../../src/db/open.ts";
import { Format, Length, Race } from "@kingofthemine/core";
import { newMatch } from "../../src/game/match.ts";

const url = process.env.DATABASE_URL;
const schema = `test_${randomBytes(4).toString("hex")}`;

describe.skipIf(!url)("moving to another chain", () => {
  beforeAll(async () => {
    const admin = openDb(url!);
    await admin.query(`CREATE SCHEMA ${schema}`);
    await admin.end();
  });
  afterAll(async () => {
    const admin = openDb(url!);
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  });

  const open = (chainId: string) => openStorage(url!, { schema, writeEveryMs: 10, chainId });
  async function restart(storage: Storage, chainId: string): Promise<Storage> {
    await storage.close();
    return open(chainId);
  }
  const chainOf = async (storage: Storage) =>
    (await storage.db.query<{ chain_id: string }>("SELECT chain_id FROM chain")).rows.map((row) => row.chain_id);

  // Bob has an email account, bound to player 7 on the old chain from his
  // phone (g1bob, the home) and his laptop (g1laptop). Carol plays with a
  // wallet. Dan signed in by email but never played a ranked match.
  const values: Record<string, string> = {
    "account/bob@example.com": JSON.stringify({
      chainPlayerId: 7,
      chainAddress: "g1bob",
      home: "g1bob",
      createdAt: 1_000_000,
    }),
    "home/g1laptop": "g1bob",
    "player-email/7": "bob@example.com",
    "player-home/7": "g1bob",
    "chain-player/7": "g1laptop",
    "profile/g1laptop": JSON.stringify({
      playerId: 7,
      xp: 1200,
      level: 4,
      levelXp: 200,
      nextLevelXp: 500,
      title: "",
      frame: "",
    }),
    "friends/7": JSON.stringify({ "9": { state: "friend", since: 1_000_200 } }),
    "friends/9": JSON.stringify({ "7": { state: "friend", since: 1_000_200 } }),
    "wallet/g1carolwallet": JSON.stringify({ home: "g1carolphone", createdAt: 1_000_100 }),
    "wallet-key/g1carolphone": "g1carolwallet",
    "player-home/9": "g1carolphone",
    "account/dan@example.com": JSON.stringify({
      chainPlayerId: 0,
      chainAddress: "",
      home: "g1dan",
      createdAt: 1_000_300,
    }),
    "key/g1dan": "dan@example.com",
    "xp/g1bob": JSON.stringify({ xp: 1200, winDay: 20_420 }),
    "shop/g1bob": JSON.stringify({ premium: ["no-ads"], owned: ["moss-crystal"], wearing: {}, payments: [] }),
  };

  test("a first start records the chain; the same chain changes nothing", async () => {
    let storage = await open("onyx-1");
    expect(await chainOf(storage)).toEqual(["onyx-1"]);
    for (const [key, value] of Object.entries(values)) storage.kv.set(key, value);
    storage = await restart(storage, "onyx-1");
    for (const key of Object.keys(values)) expect(storage.kv.get(key), key).not.toBeNull();
    expect(JSON.parse(storage.kv.get("account/bob@example.com")!).chainPlayerId).toBe(7);
    await storage.close();
  });

  test("a new chain forgets the old chain's numbers and keeps every key's progress", async () => {
    let storage = await open("onyx-1");
    for (const [key, value] of Object.entries(values)) storage.kv.set(key, value);
    const bob = { address: "g1bob", playerId: 1, name: "Bob", race: Race.Gnome, bot: false, chainId: 7 };
    const lobby = newMatch(5, Format.Duel, Length.Short, 1_000_000, bob);
    lobby.invite = { from: 7, fromName: "Bob", to: [9], names: ["Carol"], team: 0, declined: [] };
    const waiting = newMatch(4, Format.Duel, Length.Short, 999_000, { ...bob, playerId: 1 });
    waiting.settled = true;
    storage.games.save({
      nextMatchId: 6,
      nextPlayerId: 2,
      players: [{ id: 1, address: "g1bob", name: "Bob", bot: false }],
      matches: [waiting, lobby],
      forgotten: [],
      unrecorded: [4],
    });
    storage = await restart(storage, "gnoland-1");
    expect(await chainOf(storage)).toEqual(["gnoland-1"]);
    const { kv } = storage;

    // Bob's account waits for the new chain: his two keys bind again with his next result.
    expect(JSON.parse(kv.get("account/bob@example.com")!)).toMatchObject({
      chainPlayerId: 0,
      chainAddress: "",
      home: "g1bob",
    });
    expect(kv.get("key/g1bob")).toBe("bob@example.com");
    expect(kv.get("key/g1laptop")).toBe("bob@example.com");
    // Dan's key was already waiting; Carol's wallet key never belongs to an email.
    expect(kv.get("key/g1dan")).toBe("dan@example.com");
    expect(kv.get("key/g1carolphone")).toBeNull();
    expect(kv.get("wallet-key/g1carolphone")).toBe("g1carolwallet");

    // What was kept by player number is gone; the progress, kept by key, stays.
    for (const key of [
      "player-email/7",
      "player-home/7",
      "player-home/9",
      "chain-player/7",
      "profile/g1laptop",
      "friends/7",
      "friends/9",
    ]) {
      expect(kv.get(key), key).toBeNull();
    }
    expect(kv.get("home/g1laptop")).toBe("g1bob");
    expect(JSON.parse(kv.get("xp/g1bob")!)).toEqual({ xp: 1200, winDay: 20_420 });
    expect(JSON.parse(kv.get("shop/g1bob")!)).toMatchObject({ premium: [], owned: ["moss-crystal"] });

    // The result waiting for the old chain stays off chain; the open match keeps no old number.
    const games = storage.games.load()!;
    expect(games.unrecorded).toEqual([]);
    const open5 = games.matches.find((match) => match.id === 5)!;
    expect(open5.invite).toBeUndefined();
    expect(open5.seats.every((seat) => seat.chainId === undefined)).toBe(true);

    // Back on the same chain: nothing more is forgotten.
    kv.set("player-home/1", "g1bob");
    storage = await restart(storage, "gnoland-1");
    expect(storage.kv.get("player-home/1")).toBe("g1bob");
    await storage.close();
  });
});

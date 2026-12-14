// The server's data through Postgres: each kind of key goes into its table
// and comes back the same after a restart. Runs when DATABASE_URL is set
// (`make test` starts the database), in a schema of its own, dropped after.

import { randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { openDb } from "../../src/db/pg.ts";
import { openStorage, type Storage } from "../../src/db/open.ts";
import { Format, Length, Race } from "@kingofthemine/core";
import type { GamesChanges } from "../../src/game/games.ts";
import { newMatch } from "../../src/game/match.ts";

const url = process.env.DATABASE_URL;
const schema = `test_${randomBytes(4).toString("hex")}`;

describe.skipIf(!url)("Postgres storage", () => {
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

  const open = () => openStorage(url!, { schema, writeEveryMs: 10 });
  /** Writes, closes, and opens again: what a restart of the server reads. */
  async function restart(storage: Storage): Promise<Storage> {
    await storage.close();
    return open();
  }

  const values: Record<string, string> = {
    "session/tok123": JSON.stringify({ address: "g1alice", expires: 1_900_000 }),
    "profile/g1alice": JSON.stringify({
      playerId: 4,
      xp: 1200,
      level: 4,
      levelXp: 200,
      nextLevelXp: 500,
      title: "",
      frame: "bronze",
    }),
    "xp/g1guest": JSON.stringify({ xp: 620, winDay: 20_420 }),
    "bots.levels": JSON.stringify({ "3": 0, "12": 2 }),
    "signin/abc": JSON.stringify({ email: "a@example.com", from: "g1guest", expires: 1_000_900 }),
    "account/a@example.com": JSON.stringify({
      chainPlayerId: 0,
      chainAddress: "",
      home: "g1guest",
      createdAt: 1_000_000,
    }),
    "account/b@example.com": JSON.stringify({ chainPlayerId: 7, chainAddress: "g1bob", createdAt: 1_000_100 }),
    "key/g1key": "a@example.com",
    "player-email/7": "b@example.com",
    "friends/7": JSON.stringify({
      "4": { state: "friend", since: 1_000_200 },
      "9": { state: "sent", since: 1_000_300 },
    }),
    "guest-email/g1guest": "a@example.com",
    "wallet/g1wallet": JSON.stringify({ home: "g1phone", createdAt: 1_000_150 }),
    "wallet-key/g1phone": "g1wallet",
    "guest-wallet/g1guest2": "g1wallet",
    "home/g1key": "g1guest",
    "player-home/7": "g1bob",
    "challenges/g1guest": JSON.stringify({
      nuggets: 60,
      day: 20_400,
      daily: [1, 0, 3],
      dailyIds: ["win", "rats", "build"],
      chestOpened: false,
      streak: 2,
      streakDay: 20_399,
      bestStreak: 4,
      counts: [10_000_000, 0, 5],
      tiers: [1, 0],
      tierAt: [1_000_000, 0],
      owned: ["founder-frame"],
      frame: "founder-frame",
      title: "",
      reports: [{ matchId: 3, daily: [], xp: 40 }],
    }),
    "chain-player/7": "g1bob",
    "campaign/g1guest": JSON.stringify([3, 2, 0, 1]),
    "shop/lastPayment": "12",
    "shop/g1guest": JSON.stringify({
      premium: ["no-ads"],
      owned: ["moss-crystal"],
      wearing: { crystal: "moss-crystal" },
      payments: [
        { at: 1_000_400, pack: "lava-burst", id: "demo-0", hash: "e7e0ee" },
        { at: 1_000_500, pack: "pouch", id: "demo-1", n: 12 },
      ],
    }),
    "clicks/3": JSON.stringify({ g1alice: 240, g1bob: 180 }),
    "support/last": "2",
    "support/g1guest": JSON.stringify([
      {
        n: 1,
        at: 1_000_600,
        topic: "purchase",
        message: "I bought a pouch but have no diamonds.",
        address: "g1key",
        playerId: null,
        email: "a@example.com",
        matchId: null,
        payment: "demo-1",
      },
      {
        n: 2,
        at: 1_000_700,
        topic: "match",
        message: "My opponent never moved.",
        address: "g1key",
        playerId: 7,
        email: null,
        matchId: 3,
        payment: null,
      },
    ]),
  };

  test("every kind of key comes back the same after a restart", async () => {
    let storage = await open();
    for (const [key, value] of Object.entries(values)) storage.kv.set(key, value);
    storage = await restart(storage);
    // Values are JSON, or plain text (an email, an address): compared as what they mean.
    const meaning = (value: string | null) => {
      try {
        return JSON.parse(value ?? "null") as unknown;
      } catch {
        return value;
      }
    };
    for (const [key, value] of Object.entries(values))
      expect(meaning(storage.kv.get(key)), key).toEqual(meaning(value));

    // Changes and removals are written too; a key no table keeps is refused.
    storage.kv.set("campaign/g1guest", JSON.stringify([3, 3, 1, 1, 2]));
    storage.kv.set("bots.levels", JSON.stringify({ "12": 1, "15": 0 }));
    storage.kv.set("clicks/3", JSON.stringify({ g1alice: 300 }));
    storage.kv.remove("session/tok123");
    storage.kv.remove("key/g1key");
    storage.kv.set(
      "friends/7",
      JSON.stringify({ "4": { state: "friend", since: 1_000_200 }, "9": { state: "friend", since: 1_000_400 } }),
    );
    expect(() => storage.kv.set("mystery/1", "x")).toThrow('no table keeps "mystery"');
    // Secrets never go to the database.
    expect(() => storage.kv.set("bots.keys", "[]")).toThrow('no table keeps "bots.keys"');
    storage = await restart(storage);
    expect(storage.kv.get("campaign/g1guest")).toBe("[3,3,1,1,2]");
    expect(JSON.parse(storage.kv.get("bots.levels")!)).toEqual({ "12": 1, "15": 0 });
    expect(JSON.parse(storage.kv.get("clicks/3")!)).toEqual({ g1alice: 300 });
    expect(storage.kv.get("session/tok123")).toBeNull();
    expect(storage.kv.get("key/g1key")).toBeNull();
    const links = (
      await storage.db.query("SELECT friend_id, state, since FROM friends WHERE player_id = 7 ORDER BY friend_id")
    ).rows;
    expect(links).toEqual([
      { friend_id: 4, state: "friend", since: 1_000_200 },
      { friend_id: 9, state: "friend", since: 1_000_400 },
    ]);
    const stars = (
      await storage.db.query("SELECT level, stars FROM campaign_stars WHERE home = 'g1guest' ORDER BY level")
    ).rows;
    expect(stars).toEqual([1, 2, 3, 4, 5].map((level, i) => ({ level, stars: [3, 3, 1, 1, 2][i] })));
    await storage.close();
  });

  test("the shop's table keeps every payment, the player's JSON the last 50", async () => {
    let storage = await open();
    const payments = Array.from({ length: 55 }, (_, i) => ({
      at: 2_000_000 + i,
      pack: "pouch",
      id: `demo-${i}`,
      n: 100 + i,
    }));
    for (let i = 0; i < payments.length; i += 5) {
      storage.kv.set(
        "shop/g1carol",
        JSON.stringify({ premium: [], owned: [], wearing: {}, payments: payments.slice(0, i + 5).slice(-50) }),
      );
      await storage.writer.flush();
    }
    storage = await restart(storage);
    expect((JSON.parse(storage.kv.get("shop/g1carol")!) as { payments: unknown[] }).payments).toHaveLength(50);
    expect(
      Number((await storage.db.query("SELECT count(*) FROM shop_payments WHERE home = 'g1carol'")).rows[0].count),
    ).toBe(55);
    await storage.close();
  });

  test("the matches: only what changed is written, and it all comes back", async () => {
    let storage = await open();
    expect(storage.games.load()).toBeNull();
    const alice = { address: "g1alice", playerId: 1, name: "Alice", race: Race.Gnome, bot: false };
    const settled = newMatch(1, Format.Duel, Length.Short, 1_000_000, alice);
    settled.settled = true;
    const open1 = newMatch(2, Format.Duel, Length.Short, 1_000_100, { ...alice, address: "g1bob", playerId: 2 });
    const first: GamesChanges = {
      nextMatchId: 2,
      nextPlayerId: 2,
      players: [
        { id: 1, address: "g1alice", name: "Alice", bot: false },
        { id: 2, address: "g1bot", name: "Bot", bot: true },
      ],
      matches: [{ ...settled, journal: ['1000010 0 {"kind":"surrender"}'] }, open1],
      forgotten: [],
      unrecorded: [1],
    };
    storage.games.save(first);
    storage = await restart(storage);
    const { forgotten: _, ...saved } = first;
    expect(storage.games.load()).toEqual(saved);
    expect((await storage.db.query("SELECT id, status FROM matches ORDER BY id")).rows).toEqual([
      { id: 1, status: "settled" },
      { id: 2, status: "open" },
    ]);

    // Only the match that changed comes with the next save; the other stays as it was.
    const cancelled = { ...open1, cancelled: true };
    storage.games.save({ ...first, players: [], matches: [cancelled], unrecorded: [] });
    storage = await restart(storage);
    expect(storage.games.load()).toEqual({ ...saved, matches: [saved.matches[0], cancelled], unrecorded: [] });
    expect((await storage.db.query("SELECT status FROM matches WHERE id = 2")).rows[0].status).toBe("cancelled");

    // A match forgotten leaves the table.
    storage.games.save({ ...first, players: [], matches: [], forgotten: [1], unrecorded: [] });
    storage = await restart(storage);
    expect(storage.games.load()?.matches).toEqual([cancelled]);
    await storage.close();
  });
});

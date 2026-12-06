import { beforeEach, describe, expect, test } from "vitest";
import { Building, Format, Hero, Length, Race } from "@kingofthemine/core";
import { NotFound } from "../../src/errors.ts";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games } from "../../src/game/games.ts";

let now = 0;
let store = new MemoryGameStore();
const newGames = () => new Games(store, () => now);

beforeEach(() => {
  now = 1_000_000;
  store = new MemoryGameStore();
});

describe("games", () => {
  test("a player brings the skins they wear and the emotes they own from the shop", () => {
    const g = newGames();
    const lava = {
      crystal: "lava",
      burst: "lava",
      island: "base",
      mascot: "base",
      pickaxe: "lava",
      attacks: "base",
      buildings: "base",
      heroes: "frost",
    };
    g.seatExtras = (address) => (address === "alice" ? { skins: lava, emotesOwned: [9] } : {});
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(id, "bob", Race.Goblin);
    now += 10;
    const [alice, bob] = g.view(id).players!;
    expect(alice!.skins).toEqual(lava);
    expect(bob!.skins).toBeUndefined();
    g.play(id, "alice", [{ kind: "emote", emote: 9 }]); // a gesture alice owns
    expect(() => g.play(id, "bob", [{ kind: "emote", emote: 9 }])).toThrow("get this emote in the shop first");
  });

  test("the journal of the moves, and its proof once settled", async () => {
    const { createHash } = await import("node:crypto");
    const g = newGames();
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(id, "bob", Race.Goblin);
    now += 10;
    g.play(id, "alice", [{ kind: "build", building: Building.Prospector }]);
    g.play(id, "bob", [{ kind: "emote", emote: 1 }]); // emotes stay out of the journal
    expect(g.view(id).emotes).toEqual([{ at: now, seat: 1, emote: 1 }]);
    expect(() => g.play(id, "bob", [{ kind: "emote", emote: 2 }])).toThrow("one emote every 3 seconds");
    expect(() => g.play(id, "bob", [{ kind: "emote", emote: 99 }])).toThrow("unknown emote");
    expect(() => g.play(id, "bob", [{ kind: "emote", emote: 9 }])).toThrow("get this emote in the shop first");
    expect(g.journal(id)).toBeNull(); // secret while the match is on
    g.play(id, "bob", [{ kind: "surrender" }]);
    now += 11;
    g.sweep();
    const lines = [`${now - 11} 0 {"kind":"build","building":1}`, `${now - 11} 1 {"kind":"surrender"}`];
    const proof = createHash("sha256").update(lines.join("\n")).digest("hex");
    expect(g.journal(id)).toEqual({ proof, lines });
    expect(g.view(id).proof).toBe(proof);
  });

  test("players get an id on their first visit", () => {
    const g = newGames();
    expect(g.playerOf("alice")).toBeNull();
    const alice = g.player("alice");
    expect(g.player("alice")).toBe(alice);
    expect(g.player("bob").id).toBe(alice.id + 1);
  });

  test("open lobbies and a player's matches", () => {
    const g = newGames();
    expect(g.openMatches()).toEqual([]);
    const first = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    const second = g.create("carol", Format.Duel, Length.Short, Race.Gnome);
    expect(g.openMatches()).toEqual([
      { id: first, format: 0, length: 0, taken: 1, seats: 2, free: [0, 1], lobbyDeadline: now + 300 },
      expect.objectContaining({ id: second }),
    ]);
    g.join(first, "bob", Race.Goblin);
    expect(g.openMatches().map((m) => m.id)).toEqual([second]); // a full match is no longer open
    expect(g.playerMatches(g.player("alice").id)).toEqual([{ id: first, format: 0, length: 0, status: "starting" }]);
    expect(g.playerMatches(999)).toEqual([]);
    expect(() => g.view(42)).toThrow(NotFound);
  });

  test("one match at a time: a new seat leaves the lobbies, and a match that starts or runs refuses another", () => {
    const g = newGames();
    const homes = new Map([["alice-laptop", "alice"]]);
    g.homeOf = (a) => homes.get(a) ?? a;
    g.player("flint", true, "Flint (bot)");
    const a = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    const b = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    expect(g.match(a).cancelled).toBe(true); // alice left her first lobby, empty now
    expect(g.openMatches().map((m) => m.id)).toEqual([b]);

    g.join(b, "bob", Race.Goblin);
    expect(g.busy("alice")).toBe(true);
    expect(g.busy("alice-laptop")).toBe(true); // another key of alice
    expect(() => g.create("alice", Format.Duel, Length.Short, Race.Gnome)).toThrow("you are playing a match already");
    expect(() => g.create("alice-laptop", Format.Duel, Length.Short, Race.Gnome)).toThrow(
      "you are playing a match already",
    );

    // A bot plays several matches at once.
    const c = g.create("carol", Format.Duel, Length.Short, Race.Gnome);
    const d = g.create("dave", Format.Duel, Length.Short, Race.Gnome);
    g.join(c, "flint", Race.Goblin);
    g.join(d, "flint", Race.Goblin);
    expect([c, d].map((id) => g.match(id).seats.length)).toEqual([2, 2]);
  });

  test("giving up a ranked match closes Find a player for 5 minutes, on every key", () => {
    const g = newGames();
    const homes = new Map([["alice-laptop", "alice"]]);
    g.homeOf = (a) => homes.get(a) ?? a;
    const ranked = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(ranked, "bob", Race.Goblin);
    g.markOnChain(ranked); // found by the queue, between ranked players
    const friendly = g.create("carol", Format.Duel, Length.Short, Race.Gnome);
    g.join(friendly, "dave", Race.Goblin);
    expect(g.view(ranked).leaveWait).toBe(300); // what the app tells before the player leaves
    expect(g.view(friendly).leaveWait).toBeUndefined();
    now += 30;
    g.play(ranked, "alice", [{ kind: "surrender" }]);
    g.play(friendly, "carol", [{ kind: "surrender" }]);
    expect(g.busy("alice")).toBe(false); // the match is over: bots and the story are open
    expect(g.queueWait("alice")).toBe(300);
    expect(g.queueWait("alice-laptop")).toBe(300);
    expect(g.queueWait("bob")).toBe(0); // the winner waits for nothing
    expect(g.queueWait("carol")).toBe(0); // an unranked match costs no wait
    now += 299;
    expect(g.queueWait("alice")).toBe(1);
    now += 1;
    expect(g.queueWait("alice")).toBe(0);
  });

  test("moves sent together apply all or none", () => {
    const g = newGames();
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(id, "bob", Race.Gnome);
    now += 20; // 10 s into the match: 110 gems, 10 s of clicking in hand
    expect(() =>
      g.play(id, "alice", [
        { kind: "mine", gems: 3_000 },
        { kind: "build", building: Building.CrystalForge },
      ]),
    ).toThrow("not enough gems");
    expect(g.view(id).players![0]!.stock).toBe(110_000); // the mined gems did not stay either
    expect(
      g.play(id, "alice", [
        { kind: "mine", gems: 3_000 },
        { kind: "build", building: Building.Prospector },
      ]),
    ).toEqual([3_000, 0]);
    expect(g.view(id).players![0]!.stock).toBe(89_000); // 110 + 3 − 24 (a Prospector at 40 % of 60 in 3 minutes)
    expect(() => g.play(id, "alice", [])).toThrow("send 1 to 16 moves");
    expect(() => g.play(id, "alice", [{ kind: "dance" } as never])).toThrow("unknown move");
    expect(() => g.play(id, "alice", [{ kind: "build", building: "1" } as never])).toThrow("unknown building");
  });

  test("the sweep settles once the last mined gems can no longer arrive", () => {
    const g = newGames();
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(id, "bob", Race.Gnome);
    g.markOnChain(id); // a ranked match found by the queue
    const friendly = g.create("carol", Format.Duel, Length.Short, Race.Gnome);
    g.join(friendly, "dave", Race.Gnome);
    now += 10 + 180;
    expect(g.sweep()).toEqual([]);
    now += 10;
    expect(g.sweep()).toEqual([id, friendly]);
    expect(g.sweep()).toEqual([]);
    expect(g.view(id)).toMatchObject({ status: "settled", winner: -1, recorded: false, onChain: true });
    // Only the ranked match goes on chain; the other one is final at once, on the server.
    expect(g.toRecord().map((m) => m.id)).toEqual([id]);
    expect(g.view(friendly)).toMatchObject({ status: "settled", recorded: true, ranked: false });

    g.recorded(id, { ranked: true, eloDeltas: [16, -16], xp: [160, 40] });
    expect(g.toRecord()).toEqual([]);
    expect(g.view(id)).toMatchObject({ ranked: true, recorded: true });
    expect(g.view(id).summary!.map((p) => p.eloDelta)).toEqual([16, -16]);
    expect(g.view(id).summary!.map((p) => p.xp)).toEqual([160, 40]);
  });

  test("a restart keeps everything", () => {
    const g = newGames();
    const id = g.create("alice", Format.Duel, Length.Short, Race.Sprite);
    g.join(id, "bob", Race.Dwarf);
    now += 30;
    g.play(id, "alice", [{ kind: "build", building: Building.Prospector }]);
    g.flush();
    const again = newGames();
    expect(again.view(id)).toEqual(g.view(id));
    // The journal comes back too, kept out of the match state.
    expect("journal" in again.match(id)).toBe(false);
    now += 400;
    again.sweep();
    expect(again.journal(id)!.lines).toEqual([`${now - 400} 0 {"kind":"build","building":${Building.Prospector}}`]);
    expect(again.player("carol").id).toBe(3);
    expect(again.create("carol", Format.Duel, Length.Short, Race.Gnome)).toBe(id + 1);
  });

  test("old matches are forgotten once their result is on chain", () => {
    const g = newGames();
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    g.join(id, "bob", Race.Gnome);
    g.markOnChain(id);
    now += 400;
    g.sweep();
    now += 8 * 24 * 3600;
    g.sweep();
    expect(g.view(id).status).toBe("settled"); // kept: not recorded yet
    g.recorded(id, { ranked: false, eloDeltas: [0, 0], xp: [0, 0] });
    g.sweep();
    expect(() => g.view(id)).toThrow("unknown match");
  });
});

describe("lengths", () => {
  test("new matches last 3 or 5 minutes; 15 minutes is closed for now", () => {
    const g = new Games(store, () => now);
    expect(() => g.create("alice", Format.Duel, Length.Long, Race.Gnome)).toThrow(
      "matches last 3 or 5 minutes for now",
    );
    expect(g.view(g.create("alice", Format.Duel, Length.Medium, Race.Gnome)).length).toBe(Length.Medium);
  });
});

describe("levels", () => {
  test("races and heroes unlock with the level; bots play everything", () => {
    const levels: Record<string, number> = { newbie: 1, veteran: 5 };
    const g = new Games(store, () => now);
    g.levelOf = (address) => levels[address] ?? 1;
    expect(() => g.create("newbie", Format.Duel, Length.Short, Race.Dwarf)).toThrow(
      "reach level 3 to play the Rock Golems",
    );
    const id = g.create("newbie", Format.Duel, Length.Short, Race.Goblin);
    expect(() => g.changeRace(id, "newbie", Race.Sprite)).toThrow("reach level 5 to play the Spark Wisps");
    g.player("flint", true, "Flint (bot)");
    g.join(id, "flint", Race.Sprite); // a bot: no level needed
    expect(g.view(id).players!.map((p) => p.heroLocks)).toEqual([
      [0, 2, 0, 4, 0, 5],
      [0, 0, 0, 0, 0, 0],
    ]);
    now += 10;
    g.match(id).seats[0]!.stock = 10_000_000;
    expect(() => g.play(id, "newbie", [{ kind: "hire", hero: Hero.Pilferer }])).toThrow(
      "reach level 4 to hire this hero",
    );
    g.play(id, "newbie", [{ kind: "hire", hero: Hero.RatTamer }]);

    const other = g.create("veteran", Format.Duel, Length.Short, Race.Sprite);
    expect(g.view(other).players![0]!.heroLocks).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("a full lobby notes each seat's player on chain, and a key stays in its match until the result is on chain", () => {
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const g = new Games(store, () => now);
    const full: number[] = [];
    g.onFull = (m) => full.push(m.id);
    const id = g.create("alice", Format.Duel, Length.Short, Race.Gnome);
    expect(full).toEqual([]);
    g.join(id, "bob", Race.Goblin);
    expect(full).toEqual([id]);

    g.freezeChainId(id, "bob", 7);
    g.freezeChainId(id, "bob", 8); // noted once
    expect(g.match(id).seats[1]!.chainId).toBe(7);
    g.markOnChain(id);
    // A match that stays on the server holds its keys only while it is played.
    const friendly = g.create("carol", Format.Duel, Length.Short, Race.Gnome);
    g.join(friendly, "dave", Race.Goblin);

    expect(g.inMatch("bob")).toBe(true);
    expect(g.inMatch("carol")).toBe(true);
    now += 400;
    g.sweep();
    expect(g.inMatch("bob")).toBe(true); // settled, not on chain yet
    expect(g.inMatch("carol")).toBe(false);
    g.recorded(id, { ranked: false, eloDeltas: [0, 0], xp: [0, 0] });
    expect(g.inMatch("bob")).toBe(false);
  });
});

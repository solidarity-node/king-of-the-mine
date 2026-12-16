import { beforeEach, describe, expect, test, vi } from "vitest";
import { AnyRace, AttackKind, Building, Format, Hero, Length, Race } from "@kingofthemine/core";
import { NotFound } from "../../src/errors.ts";
import { MemoryGameStore } from "../../src/db/games.ts";
import { Games, type GameStore, type GamesChanges } from "../../src/game/games.ts";
import * as Rules from "../../src/game/rules.ts";
import { seedLevels } from "../../src/progress/campaignLevels.ts";

let now = 0;
/** The seconds between a full lobby and the start, the same for every length. */
const countdown = Rules.timingsFor(Length.Short).countdown;
let store = new MemoryGameStore();
const newGames = () => new Games(store, () => now);

beforeEach(() => {
  now = 1_000_000;
  store = new MemoryGameStore();
});

describe("games", () => {
  test("a player brings the skins they wear and the emotes they own from the shop", () => {
    const games = newGames();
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
    games.seatExtras = (address) => (address === "alice" ? { skins: lava, emotesOwned: [9] } : {});
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    now += countdown;
    const [alice, bob] = games.view(id).players!;
    expect(alice!.skins).toEqual(lava);
    expect(bob!.skins).toBeUndefined();
    games.play(id, "alice", [{ kind: "emote", emote: 9 }]); // a gesture alice owns
    expect(() => games.play(id, "bob", [{ kind: "emote", emote: 9 }])).toThrow("get this emote in the shop first");
  });

  test("the journal of the moves, and its proof once settled", async () => {
    const { createHash } = await import("node:crypto");
    const games = newGames();
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Goblin);
    now += countdown;
    games.play(id, "alice", [{ kind: "build", building: Building.Prospector }]);
    games.play(id, "bob", [{ kind: "emote", emote: 1 }]); // emotes stay out of the journal
    expect(games.view(id).emotes).toEqual([{ at: now, seat: 1, emote: 1 }]);
    expect(() => games.play(id, "bob", [{ kind: "emote", emote: 2 }])).toThrow("one emote every 3 seconds");
    expect(() => games.play(id, "bob", [{ kind: "emote", emote: 99 }])).toThrow("unknown emote");
    expect(() => games.play(id, "bob", [{ kind: "emote", emote: 9 }])).toThrow("get this emote in the shop first");
    expect(games.journal(id)).toBeNull(); // secret while the match is on
    games.play(id, "bob", [{ kind: "surrender" }]);
    now += 11;
    games.sweep();
    const lines = [`${now - 11} 0 {"kind":"build","building":1}`, `${now - 11} 1 {"kind":"surrender"}`];
    const proof = createHash("sha256").update(lines.join("\n")).digest("hex");
    expect(games.journal(id)).toEqual({ proof, lines });
    expect(games.view(id).proof).toBe(proof);
  });

  test("players get an id on their first visit", () => {
    const games = newGames();
    expect(games.playerOf("alice")).toBeNull();
    const alice = games.player("alice");
    expect(games.player("alice")).toBe(alice);
    expect(games.player("bob").id).toBe(alice.id + 1);
  });

  test("open lobbies and a player's matches", () => {
    const games = newGames();
    expect(games.openMatches()).toEqual([]);
    const first = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    const second = games.create("carol", Format.Duel, Length.Short, Race.Gnome);
    expect(games.openMatches()).toEqual([
      { id: first, format: 0, length: 0, taken: 1, seats: 2, free: [0, 1], lobbyDeadline: now + 300 },
      expect.objectContaining({ id: second }),
    ]);
    games.join(first, "bob", Race.Goblin);
    expect(games.openMatches().map((match) => match.id)).toEqual([second]); // a full match is no longer open
    expect(games.playerMatches(games.player("alice").id)).toEqual([
      { id: first, format: 0, length: 0, status: "starting" },
    ]);
    expect(games.playerMatches(999)).toEqual([]);
    expect(() => games.view(42)).toThrow(NotFound);
  });

  test("one match at a time: a new seat leaves the lobbies, and a match that starts or runs refuses another", () => {
    const games = newGames();
    const homes = new Map([["alice-laptop", "alice"]]);
    games.homeOf = (address) => homes.get(address) ?? address;
    games.player("flint", true, "Flint (bot)");
    const first = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    const second = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    expect(games.match(first).cancelled).toBe(true); // alice left her first lobby, empty now
    expect(games.openMatches().map((match) => match.id)).toEqual([second]);

    games.join(second, "bob", Race.Goblin);
    expect(games.busy("alice")).toBe(true);
    expect(games.busy("alice-laptop")).toBe(true); // another key of alice
    expect(() => games.create("alice", Format.Duel, Length.Short, Race.Gnome)).toThrow(
      "you are playing a match already",
    );
    expect(() => games.create("alice-laptop", Format.Duel, Length.Short, Race.Gnome)).toThrow(
      "you are playing a match already",
    );

    // A bot plays several matches at once.
    const third = games.create("carol", Format.Duel, Length.Short, Race.Gnome);
    const fourth = games.create("dave", Format.Duel, Length.Short, Race.Gnome);
    games.join(third, "flint", Race.Goblin);
    games.join(fourth, "flint", Race.Goblin);
    expect([third, fourth].map((id) => games.match(id).seats.length)).toEqual([2, 2]);
  });

  test("giving up a ranked match closes Find a player for 5 minutes, on every key", () => {
    const games = newGames();
    const homes = new Map([["alice-laptop", "alice"]]);
    games.homeOf = (address) => homes.get(address) ?? address;
    const ranked = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(ranked, "bob", Race.Goblin);
    games.markOnChain(ranked); // found by the queue, between ranked players
    const friendly = games.create("carol", Format.Duel, Length.Short, Race.Gnome);
    games.join(friendly, "dave", Race.Goblin);
    expect(games.view(ranked).leaveWait).toBe(300); // what the app tells before the player leaves
    expect(games.view(friendly).leaveWait).toBeUndefined();
    now += 30;
    games.play(ranked, "alice", [{ kind: "surrender" }]);
    games.play(friendly, "carol", [{ kind: "surrender" }]);
    expect(games.busy("alice")).toBe(false); // the match is over: bots and the story are open
    expect(games.queueWait("alice")).toBe(300);
    expect(games.queueWait("alice-laptop")).toBe(300);
    expect(games.queueWait("bob")).toBe(0); // the winner waits for nothing
    expect(games.queueWait("carol")).toBe(0); // an unranked match costs no wait
    now += 299;
    expect(games.queueWait("alice")).toBe(1);
    now += 1;
    expect(games.queueWait("alice")).toBe(0);
  });

  test("moves sent together apply all or none", () => {
    const games = newGames();
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Gnome);
    now += countdown + 10; // 10 s into the match: 310 gems (300 to start in 3 minutes), 10 s of tapping in hand
    expect(() =>
      games.play(id, "alice", [
        { kind: "mine", gems: 3_000 },
        { kind: "build", building: Building.CrystalForge },
      ]),
    ).toThrow("not enough gems");
    expect(games.view(id).players![0]!.stock).toBe(310_000); // the mined gems did not stay either
    expect(
      games.play(id, "alice", [
        { kind: "mine", gems: 3_000 },
        { kind: "build", building: Building.Prospector },
      ]),
    ).toEqual([3_000, 0]);
    expect(games.view(id).players![0]!.stock).toBe(295_000); // 310 + 3 − 18 (a Prospector at 30 % of 60 in 3 minutes)
    expect(() => games.play(id, "alice", [])).toThrow("send 1 to 16 moves");
    expect(() => games.play(id, "alice", [{ kind: "dance" } as never])).toThrow("unknown move");
    expect(() => games.play(id, "alice", [{ kind: "build", building: "1" } as never])).toThrow("unknown building");
  });

  test("the sweep settles once the last mined gems can no longer arrive", () => {
    const games = newGames();
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Gnome);
    games.markOnChain(id); // a ranked match found by the queue
    const friendly = games.create("carol", Format.Duel, Length.Short, Race.Gnome);
    games.join(friendly, "dave", Race.Gnome);
    now += countdown + 180;
    expect(games.sweep()).toEqual([]);
    now += Rules.MineGrace;
    expect(games.sweep()).toEqual([id, friendly]);
    expect(games.sweep()).toEqual([]);
    expect(games.view(id)).toMatchObject({ status: "settled", winner: -1, recorded: false, onChain: true });
    // Only the ranked match goes on chain; the other one is final at once, on the server.
    expect(games.toRecord().map((match) => match.id)).toEqual([id]);
    expect(games.view(friendly)).toMatchObject({ status: "settled", recorded: true, ranked: false });

    games.recorded(id, { ranked: true, eloDeltas: [16, -16], xp: [160, 40] });
    expect(games.toRecord()).toEqual([]);
    expect(games.view(id)).toMatchObject({ ranked: true, recorded: true });
    expect(games.view(id).summary!.map((line) => line.eloDelta)).toEqual([16, -16]);
    expect(games.view(id).summary!.map((line) => line.xp)).toEqual([160, 40]);
  });

  test("a story level shows the experience it gave as soon as it is settled", () => {
    const games = newGames();
    games.onSettle = (match) => {
      for (const seat of match.seats) if (!seat.bot) seat.xp = 42;
    };
    games.player("bot", true, "Bot");
    const level = seedLevels[0]!;
    const id = games.createLevel("alice", level.you === AnyRace ? Race.Gnome : level.you, level);
    games.join(id, "bot", level.race, -1);
    now += countdown + level.seconds + Rules.MineGrace;
    expect(games.sweep()).toEqual([id]);
    // A story level never goes on chain: its experience is final at once.
    expect(games.toRecord()).toEqual([]);
    expect(games.view(id).summary!.map((line) => line.xp)).toEqual([42, 0]);
  });

  test("one match the rules cannot settle stops no other, and stays as it was", () => {
    const errors = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const games = newGames();
    const ids = ["alice", "carol", "erin"].map((who, i) => {
      const id = games.create(who, Format.Duel, Length.Short, Race.Gnome);
      games.join(id, `${who}-rival-${i}`, Race.Gnome);
      return id;
    });
    const [broken, fine, hooked] = ids as [number, number, number];
    // An attack from a seat that does not exist: settling this match throws.
    games.match(broken).events.push({
      id: 99,
      kind: AttackKind.Rats,
      from: 9,
      to: 0,
      cost: 0,
      launched: now + 20,
      arrive: now + 30,
      wallwalk: false,
    });
    const counted: number[] = [];
    games.onSettle = (match) => {
      if (match.id === fine) throw new Error("the hook fails");
      counted.push(match.id);
    };
    now += countdown + 180 + Rules.MineGrace;
    expect(games.sweep()).toEqual([fine, hooked]);
    expect(counted).toEqual([hooked]);
    // Left as it was, its attack still on its way: the next sweep tries again.
    expect(games.match(broken).settled).toBe(false);
    expect(games.match(broken).events).toHaveLength(1);
    expect(games.view(fine).status).toBe("settled"); // settled, though its hook failed
    expect(games.sweep()).toEqual([]);
    expect(errors).toHaveBeenCalledTimes(2); // the broken match is logged once
    errors.mockRestore();
  });

  test("a save carries only the matches changed since the last one", () => {
    const saves: GamesChanges[] = [];
    const spy: GameStore = { load: () => null, save: (changes) => void saves.push(structuredClone(changes)) };
    const games = new Games(spy, () => now);
    const first = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    const second = games.create("bob", Format.Duel, Length.Short, Race.Gnome);
    games.flush();
    expect(saves.at(-1)!.matches.map((match) => match.id)).toEqual([first, second]);
    expect(saves.at(-1)!.players.map((player) => player.address)).toEqual(["alice", "bob"]);
    games.join(first, "carol", Race.Gnome);
    games.flush();
    expect(saves.at(-1)!.matches.map((match) => match.id)).toEqual([first]);
    expect(saves.at(-1)!.players.map((player) => player.address)).toEqual(["carol"]);
    games.view(second); // a read changes nothing
    games.flush();
    expect(saves.at(-1)!).toMatchObject({ matches: [], players: [], forgotten: [] });
  });

  test("a refused join or create leaves the player in the lobby they waited in", () => {
    const games = newGames();
    games.levelOf = (address) => (address === "alice" ? 1 : 99);
    const mine = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    const filled = games.create("bob", Format.Duel, Length.Short, Race.Gnome);
    games.join(filled, "carol", Race.Gnome);
    expect(() => games.join(filled, "alice", Race.Gnome)).toThrow("this match is not open");
    const teams = games.create("dave", Format.Teams, Length.Short, Race.Gnome);
    games.join(teams, "erin", Race.Gnome, 0);
    expect(() => games.join(teams, "alice", Race.Gnome, 0)).toThrow("this team is full");
    expect(() => games.join(teams, "alice", Race.Sprite, 1)).toThrow("reach level 5 to play the Spark Wisps");
    expect(() => games.create("alice", Format.Duel, Length.Short, Race.Sprite)).toThrow("reach level 5");
    const invite = games.createInvite("gina", Format.Duel, Length.Short, Race.Gnome, {
      from: 7,
      fromName: "Gina",
      to: [8],
      names: ["Hal"],
    });
    expect(() => games.join(invite, "alice", Race.Gnome)).toThrow("this match is only for the friends invited");
    expect(games.view(mine)).toMatchObject({ status: "lobby" });
    expect(games.match(mine).seats.map((seat) => seat.address)).toEqual(["alice"]);
    // A join that passes every check still moves her.
    games.join(teams, "alice", Race.Gnome, 1);
    expect(games.view(mine).status).toBe("cancelled");
  });

  test("a restart keeps everything", () => {
    const games = newGames();
    const id = games.create("alice", Format.Duel, Length.Short, Race.Sprite);
    games.join(id, "bob", Race.Dwarf);
    now += 30;
    games.play(id, "alice", [{ kind: "build", building: Building.Prospector }]);
    games.flush();
    const again = newGames();
    expect(again.view(id)).toEqual(games.view(id));
    // The journal comes back too, kept out of the match state.
    expect("journal" in again.match(id)).toBe(false);
    now += 400;
    again.sweep();
    expect(again.journal(id)!.lines).toEqual([`${now - 400} 0 {"kind":"build","building":${Building.Prospector}}`]);
    expect(again.player("carol").id).toBe(3);
    expect(again.create("carol", Format.Duel, Length.Short, Race.Gnome)).toBe(id + 1);
  });

  test("old matches are forgotten once their result is on chain", () => {
    const games = newGames();
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    games.join(id, "bob", Race.Gnome);
    games.markOnChain(id);
    now += 400;
    games.sweep();
    now += 8 * 24 * 3600;
    games.sweep();
    expect(games.view(id).status).toBe("settled"); // kept: not recorded yet
    games.recorded(id, { ranked: false, eloDeltas: [0, 0], xp: [0, 0] });
    games.sweep();
    expect(() => games.view(id)).toThrow("unknown match");
  });
});

describe("lengths", () => {
  test("new matches last 3 or 5 minutes; 15 minutes is closed for now", () => {
    const games = new Games(store, () => now);
    expect(() => games.create("alice", Format.Duel, Length.Long, Race.Gnome)).toThrow(
      "matches last 3 or 5 minutes for now",
    );
    expect(games.view(games.create("alice", Format.Duel, Length.Medium, Race.Gnome)).length).toBe(Length.Medium);
  });
});

describe("levels", () => {
  test("races and heroes unlock with the level; bots play everything", () => {
    const levels: Record<string, number> = { newbie: 1, veteran: 5 };
    const games = new Games(store, () => now);
    games.levelOf = (address) => levels[address] ?? 1;
    expect(() => games.create("newbie", Format.Duel, Length.Short, Race.Dwarf)).toThrow(
      "reach level 3 to play the Rock Golems",
    );
    const id = games.create("newbie", Format.Duel, Length.Short, Race.Goblin);
    expect(() => games.changeRace(id, "newbie", Race.Sprite)).toThrow("reach level 5 to play the Spark Wisps");
    games.player("flint", true, "Flint (bot)");
    games.join(id, "flint", Race.Sprite); // a bot: no level needed
    expect(games.view(id).players!.map((seatView) => seatView.heroLocks)).toEqual([
      [0, 2, 0, 4, 0, 5],
      [0, 0, 0, 0, 0, 0],
    ]);
    now += countdown;
    games.match(id).seats[0]!.stock = 10_000_000;
    expect(() => games.play(id, "newbie", [{ kind: "hire", hero: Hero.Pilferer }])).toThrow(
      "reach level 4 to hire this hero",
    );
    games.play(id, "newbie", [{ kind: "hire", hero: Hero.RatTamer }]);

    const other = games.create("veteran", Format.Duel, Length.Short, Race.Sprite);
    expect(games.view(other).players![0]!.heroLocks).toEqual([0, 0, 0, 0, 0, 0]);
  });

  test("a full lobby notes each seat's player on chain, and a key stays in its match until the result is on chain", () => {
    let now = 1_000_000;
    const store = new MemoryGameStore();
    const games = new Games(store, () => now);
    const full: number[] = [];
    games.onFull = (match) => full.push(match.id);
    const id = games.create("alice", Format.Duel, Length.Short, Race.Gnome);
    expect(full).toEqual([]);
    games.join(id, "bob", Race.Goblin);
    expect(full).toEqual([id]);

    games.freezeChainId(id, "bob", 7);
    games.freezeChainId(id, "bob", 8); // noted once
    expect(games.match(id).seats[1]!.chainId).toBe(7);
    games.markOnChain(id);
    // A match that stays on the server holds its keys only while it is played.
    const friendly = games.create("carol", Format.Duel, Length.Short, Race.Gnome);
    games.join(friendly, "dave", Race.Goblin);

    expect(games.inMatch("bob")).toBe(true);
    expect(games.inMatch("carol")).toBe(true);
    now += 400;
    games.sweep();
    expect(games.inMatch("bob")).toBe(true); // settled, not on chain yet
    expect(games.inMatch("carol")).toBe(false);
    games.recorded(id, { ranked: false, eloDeltas: [0, 0], xp: [0, 0] });
    expect(games.inMatch("bob")).toBe(false);
  });
});

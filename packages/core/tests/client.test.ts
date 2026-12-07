import { describe, expect, it } from "vitest";
import { GameClient } from "../src/client.ts";
import { ServerError } from "../src/errors.ts";
import { GameServer, type Move } from "../src/server.ts";
import { MemoryStorage } from "../src/storage.ts";
import { Building, Fork, Format, Length, Race } from "../src/types.ts";

/** A game server that records the moves it gets, and answers with `answer` or refuses with `refuse`. */
function fakeServer(answer: (moves: Move[]) => number[], refuse?: string) {
  const played: Move[][] = [];
  const server = {
    play: async (_id: number, moves: Move[]) => {
      played.push(moves);
      if (refuse) throw new Error(refuse);
      return answer(moves);
    },
    createMatch: async () => 7,
  } as unknown as GameServer;
  return { server, played };
}

/** A client whose tap counter for match 1 already holds `gems` mined by hand. */
function withPending(server: GameServer, gems: number) {
  const client = new GameClient(server, new MemoryStorage());
  const tapBatcher = client.tapBatcher(1);
  tapBatcher.limit(6);
  tapBatcher.tap(gems);
  return { client, tapBatcher };
}

describe("GameClient", () => {
  it("sends the gems mined by hand before a move, and counts what the server credited for them", async () => {
    const { server, played } = fakeServer(() => [1_400, 0]);
    const { client, tapBatcher } = withPending(server, 1_500);
    await client.build(1, Building.Prospector);
    expect(played).toEqual([
      [
        { kind: "mine", gems: 1_500 },
        { kind: "build", building: Building.Prospector },
      ],
    ]);
    expect(tapBatcher.counts.pending).toBe(0);
    expect(tapBatcher.counts.credited).toBe(1_400);
  });

  it("gives the gems back to the counter when the move is refused", async () => {
    const { server } = fakeServer(() => [], "not enough gems");
    const { client, tapBatcher } = withPending(server, 1_500);
    await expect(client.build(1, Building.Prospector)).rejects.toThrow("not enough gems");
    expect(tapBatcher.counts.pending).toBe(1_500);
    expect(tapBatcher.counts.credited).toBe(0);
  });

  it("sends a free move alone when nothing was mined", async () => {
    const { server, played } = fakeServer(() => [0]);
    const client = new GameClient(server, new MemoryStorage());
    await client.choosePath(1, Fork.Pickaxe, 1);
    expect(played).toEqual([[{ kind: "path", fork: Fork.Pickaxe, path: 1 }]]);
  });

  it("keeps the race chosen and the taps counted on the device", async () => {
    const storage = new MemoryStorage();
    const { server } = fakeServer(() => [0]);
    const client = new GameClient(server, storage);
    expect(await client.createMatch(Format.Duel, Length.Short, Race.Sprite)).toBe(7);
    expect(client.chosenRace(7)).toBe(Race.Sprite);
    expect(client.chosenRace(8)).toBeNull();
    const tapBatcher = client.tapBatcher(1);
    tapBatcher.limit(6);
    tapBatcher.tap(500);
    tapBatcher.tap(500);
    // A new page on the same device starts from the taps already counted.
    expect(new GameClient(server, storage).tapBatcher(1).taps).toBe(2);
  });

  it("forgets a race the device kept that is not one", () => {
    const storage = new MemoryStorage();
    const client = new GameClient(fakeServer(() => [0]).server, storage);
    for (const stored of ["9", "-1", "1.5", "Sprite", "", "NaN"]) {
      storage.set("kingofthemine.race.3", stored);
      expect(client.chosenRace(3)).toBeNull();
    }
    storage.set("kingofthemine.race.3", String(Race.Dwarf));
    expect(client.chosenRace(3)).toBe(Race.Dwarf);
  });

  it("sends a convoy and a fake convoy as moves of kind send", async () => {
    const { server, played } = fakeServer(() => [0]);
    const client = new GameClient(server, new MemoryStorage());
    await client.send(1, 2, 5_000);
    await client.send(1, 2, 5_000, true);
    await client.decoy(1, 2, 5_000);
    expect(played).toEqual([
      [{ kind: "send", to: 2, gems: 5_000, convoy: false }],
      [{ kind: "send", to: 2, gems: 5_000, convoy: true }],
      [{ kind: "send", to: 2, gems: 5_000, decoy: true }],
    ]);
  });

  it("rejects a save of mined gems with a ServerError when the answer cannot be read", async () => {
    // A real GameServer, behind a proxy that answers with a page.
    const fake = (async () => new Response("<html></html>", { status: 200 })) as unknown as typeof fetch;
    const client = new GameClient(new GameServer("", fake), new MemoryStorage());
    await expect(client.mine(1, 1_000)).rejects.toBeInstanceOf(ServerError);
    const empty = (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch;
    await expect(new GameClient(new GameServer("", empty), new MemoryStorage()).mine(1, 1_000)).rejects.toBeInstanceOf(
      ServerError,
    );
  });
});

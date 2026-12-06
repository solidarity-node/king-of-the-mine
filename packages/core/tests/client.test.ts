import { describe, expect, it } from "vitest";
import { GameClient } from "../src/client.ts";
import type { GameServer, Move } from "../src/server.ts";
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

/** A client whose click counter for match 1 already holds `gems` mined by hand. */
function withPending(server: GameServer, gems: number) {
  const client = new GameClient(server, new MemoryStorage());
  const clicker = client.clicker(1);
  clicker.limit(6);
  clicker.click(gems);
  return { client, clicker };
}

describe("GameClient", () => {
  it("sends the gems mined by hand before a move, and counts what the server credited for them", async () => {
    const { server, played } = fakeServer(() => [1_400, 0]);
    const { client, clicker } = withPending(server, 1_500);
    await client.build(1, Building.Prospector);
    expect(played).toEqual([
      [
        { kind: "mine", gems: 1_500 },
        { kind: "build", building: Building.Prospector },
      ],
    ]);
    expect(clicker.counts.pending).toBe(0);
    expect(clicker.counts.credited).toBe(1_400);
  });

  it("gives the gems back to the counter when the move is refused", async () => {
    const { server } = fakeServer(() => [], "not enough gems");
    const { client, clicker } = withPending(server, 1_500);
    await expect(client.build(1, Building.Prospector)).rejects.toThrow("not enough gems");
    expect(clicker.counts.pending).toBe(1_500);
    expect(clicker.counts.credited).toBe(0);
  });

  it("sends a free move alone when nothing was mined", async () => {
    const { server, played } = fakeServer(() => [0]);
    const client = new GameClient(server, new MemoryStorage());
    await client.choosePath(1, Fork.Pickaxe, 1);
    expect(played).toEqual([[{ kind: "path", fork: Fork.Pickaxe, path: 1 }]]);
  });

  it("keeps the race chosen and the clicks counted on the device", async () => {
    const storage = new MemoryStorage();
    const { server } = fakeServer(() => [0]);
    const client = new GameClient(server, storage);
    expect(await client.createMatch(Format.Duel, Length.Short, Race.Sprite)).toBe(7);
    expect(client.chosenRace(7)).toBe(Race.Sprite);
    expect(client.chosenRace(8)).toBeNull();
    const clicker = client.clicker(1);
    clicker.limit(6);
    clicker.click(500);
    clicker.click(500);
    // A new page on the same device starts from the clicks already counted.
    expect(new GameClient(server, storage).clicker(1).clicks).toBe(2);
  });
});

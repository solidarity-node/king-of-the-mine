import { describe, expect, test } from "vitest";
import { Format, Length, Race } from "@kingofthemine/core";
import { Queue, type MatchMaker } from "../../src/matches/matchmaking.ts";

function setup() {
  let now = 1_000;
  let nextId = 0;
  const seats = new Map<number, Array<{ address: string; team: number }>>();
  const filled: number[] = [];
  const ranked: number[] = [];
  const maker: MatchMaker = {
    create: (address) => {
      seats.set(++nextId, [{ address, team: 0 }]);
      return nextId;
    },
    join: (id, address, _race, team) => void seats.get(id)!.push({ address, team }),
    fillWithBots: async (id) => void filled.push(id),
    ranked: (id) => void ranked.push(id),
  };
  const queue = new Queue(maker, () => now);
  return { queue, seats, filled, ranked, wait: (s: number) => (now += s) };
}

describe("find a player", () => {
  test("two players who asked for the same match play together", () => {
    const { queue, seats } = setup();
    expect(queue.join("alice", Format.Duel, Length.Short, Race.Gnome, false)).toMatchObject({
      status: "waiting",
      botsAt: 1_030,
    });
    queue.join("carol", Format.Duel, Length.Long, Race.Gnome, false); // another length: not with alice
    expect(queue.join("bob", Format.Duel, Length.Short, Race.Goblin, false)).toEqual({ status: "found", matchId: 1 });
    expect(queue.status("alice")).toEqual({ status: "found", matchId: 1 });
    expect(seats.get(1)).toEqual([
      { address: "alice", team: 0 },
      { address: "bob", team: 1 },
    ]);
    expect(queue.status("carol")).toMatchObject({ status: "waiting" });
  });

  test("ranked players meet ranked players first, then anyone", async () => {
    const { queue, wait, ranked } = setup();
    queue.join("ranked", Format.Duel, Length.Short, Race.Gnome, true);
    queue.join("guest", Format.Duel, Length.Short, Race.Gnome, false);
    expect(queue.status("ranked").status).toBe("waiting");
    wait(15);
    await queue.tick();
    expect(queue.status("ranked")).toEqual({ status: "found", matchId: 1 });
    expect(ranked).toEqual([]); // a guest in the match: it stays on the server
  });

  test("only a match of ranked players, without a bot, goes on chain", async () => {
    const { queue, wait, ranked, filled } = setup();
    queue.join("alice", Format.Duel, Length.Short, Race.Gnome, true);
    expect(queue.join("bob", Format.Duel, Length.Short, Race.Goblin, true)).toEqual({ status: "found", matchId: 1 });
    expect(ranked).toEqual([1]);
    // A ranked player alone until the bots come: unranked.
    queue.join("carol", Format.Duel, Length.Short, Race.Gnome, true);
    wait(30);
    await queue.tick();
    expect(filled).toEqual([2]);
    expect(ranked).toEqual([1]);
  });

  test("bots fill the seats of those who waited long enough", async () => {
    const { queue, seats, filled, wait } = setup();
    queue.join("a1", Format.Teams, Length.Short, Race.Gnome, false);
    queue.join("a2", Format.Teams, Length.Short, Race.Dwarf, false);
    queue.join("a3", Format.Teams, Length.Short, Race.Sprite, false);
    wait(29);
    await queue.tick();
    expect(queue.status("a1").status).toBe("waiting");
    wait(1);
    await queue.tick();
    expect(seats.get(1)).toEqual([
      { address: "a1", team: 0 },
      { address: "a2", team: 0 },
      { address: "a3", team: 1 },
    ]);
    expect(filled).toEqual([1]);
    expect(queue.status("a3")).toEqual({ status: "found", matchId: 1 });
  });

  test("a player can leave the queue", () => {
    const { queue } = setup();
    queue.join("alice", Format.Duel, Length.Short, Race.Gnome, false);
    queue.leave("alice");
    expect(queue.status("alice")).toEqual({ status: "none" });
    queue.join("bob", Format.Duel, Length.Short, Race.Gnome, false);
    expect(queue.status("bob").status).toBe("waiting");
  });
});

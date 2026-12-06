import { describe, expect, test } from "vitest";
import { Format, Length, Race } from "@kingofthemine/core";
import { Invalid } from "../../src/errors.ts";
import { GameError } from "../../src/game/match.ts";
import { Matchmaking, type MatchMaker } from "../../src/matches/matchmaking.ts";

function setup() {
  let now = 1_000;
  let nextId = 0;
  const seats = new Map<number, Array<{ address: string; team: number }>>();
  const filled: number[] = [];
  const ranked: number[] = [];
  /** Each player's level, whether they signed in, play a match, or gave up a ranked match lately (seconds to wait). */
  const players = new Map<string, { level?: number; signedIn?: boolean; busy?: boolean; wait?: number }>();
  const maker: MatchMaker = {
    create: (address) => {
      seats.set(++nextId, [{ address, team: 0 }]);
      return nextId;
    },
    join: (id, address, _race, team) => void seats.get(id)!.push({ address, team }),
    fillWithBots: async (id) => void filled.push(id),
    markOnChain: (id) => void ranked.push(id),
    busy: (address) => players.get(address)?.busy ?? false,
    levelOf: (address) => players.get(address)?.level ?? 1,
    queueWait: (address) => players.get(address)?.wait ?? 0,
    signedIn: async (address) => players.get(address)?.signedIn ?? false,
  };
  const queue = new Matchmaking(maker, () => now);
  return { queue, seats, filled, ranked, players, wait: (seconds: number) => (now += seconds) };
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

  test("a player enters the queue once they may play the match they ask for", async () => {
    const { queue, players, ranked } = setup();
    const duel = { format: Format.Duel, length: Length.Short, race: Race.Gnome };
    await expect(queue.enter("ana", { ...duel, length: Length.Long })).rejects.toThrow(Invalid);
    await expect(queue.enter("ana", { ...duel, race: Race.Sprite })).rejects.toThrow("reach level 5");
    players.set("ana", { busy: true });
    await expect(queue.enter("ana", duel)).rejects.toThrow("you are playing a match already");
    players.set("ana", { wait: 61 });
    await expect(queue.enter("ana", duel)).rejects.toThrow(GameError);
    await expect(queue.enter("ana", duel)).rejects.toThrow("opens again in 2 min");

    // Signed in and at the ranked level: they meet each other first, and their match goes on chain.
    players.set("ana", { level: 5, signedIn: true });
    players.set("ben", { level: 5, signedIn: true });
    players.set("cyd", { level: 4, signedIn: true });
    expect(await queue.enter("ana", duel)).toMatchObject({ status: "waiting" });
    expect(await queue.enter("cyd", duel)).toMatchObject({ status: "waiting" });
    expect(await queue.enter("ben", duel)).toEqual({ status: "found", matchId: 1 });
    expect(ranked).toEqual([1]);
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

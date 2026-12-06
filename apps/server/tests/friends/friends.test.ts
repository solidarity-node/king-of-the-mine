import { beforeEach, describe, expect, test } from "vitest";
import { Format, Length, MemoryStorage, Race, type FriendInvite, type PlayerCard } from "@kingofthemine/core";
import {
  FriendError,
  Friends,
  Presence,
  friendsView,
  maxFriends,
  onlineFor,
  type FriendViewDeps,
} from "../../src/friends/friends.ts";
import { Games, type GameStore } from "../../src/game/games.ts";

let now: number;
let store: MemoryStorage;
let friends: Friends;
let presence: Presence;

beforeEach(() => {
  now = 1_000_000;
  store = new MemoryStorage();
  friends = new Friends(store, () => now);
  presence = new Presence(() => now);
});

describe("friends and requests", () => {
  test("a request, then its answer, are kept on both sides", () => {
    expect(friends.request(1, 2)).toBe("sent");
    expect(friends.links(1).get(2)).toEqual({ state: "sent", since: now });
    expect(friends.links(2).get(1)).toEqual({ state: "received", since: now });
    expect(friends.request(1, 2)).toBe("sent"); // asking again changes nothing
    expect(() => friends.accept(1, 2)).toThrow("no request from this player");
    now += 60;
    friends.accept(2, 1);
    expect(friends.areFriends(1, 2) && friends.areFriends(2, 1)).toBe(true);
    expect(friends.links(1).get(2)).toEqual({ state: "friend", since: now });
    expect(() => friends.request(2, 1)).toThrow("you are already friends");
  });

  test("asking someone who already asked you makes you friends", () => {
    friends.request(1, 2);
    expect(friends.request(2, 1)).toBe("friend");
    expect(friends.areFriends(1, 2)).toBe(true);
  });

  test("a request declined, cancelled or a friendship ended is forgotten on both sides", () => {
    friends.request(1, 2);
    friends.drop(2, 1); // declined
    expect(friends.links(1).size + friends.links(2).size).toBe(0);
    expect(store.get("friends/1")).toBeNull();
    friends.request(1, 2);
    friends.drop(1, 2); // cancelled
    expect(friends.links(2).size).toBe(0);
    friends.request(1, 2);
    friends.accept(2, 1);
    friends.drop(1, 2); // ended
    expect(friends.areFriends(2, 1)).toBe(false);
    expect(() => friends.drop(1, 2)).toThrow("not in your friends");
  });

  test("limits: not yourself, a few requests waiting, a most of friends", () => {
    expect(() => friends.request(1, 1)).toThrow(FriendError);
    for (let i = 0; i < 20; i++) friends.request(1, 100 + i);
    expect(() => friends.request(1, 200)).toThrow("wait for an answer");
    for (let i = 0; i < maxFriends; i++) {
      friends.request(1000 + i, 5);
      friends.accept(5, 1000 + i);
    }
    expect(() => friends.request(5, 9999)).toThrow(`you have ${maxFriends} friends`);
  });
});

describe("the friends sheet", () => {
  const card = (id: number): PlayerCard => ({
    playerId: id,
    name: `p${id}`,
    ratings: [1000 + id, 1000],
    xp: 0,
    level: id,
    levelXp: 0,
    nextLevelXp: 50,
    title: "",
    frame: "",
    avatar: -1,
    race: 1,
    matches: 0,
    wins: 0,
    ranks: [0, 0, 0],
    ranked: true,
    since: 1,
  });
  let playing: Map<string, { id: number; endAt: number }>;
  let invites: FriendInvite[];
  const deps = (): FriendViewDeps => ({
    friends,
    presence,
    clock: () => now,
    card: async (id) => card(id),
    playingNow: (address) => playing.get(address) ?? null,
    invitesFor: () => invites,
  });
  beforeEach(() => {
    playing = new Map();
    invites = [];
  });

  test("a guest has none: they sign in first", async () => {
    expect((await friendsView(deps(), null, "signin")).need).toBe("signin");
    expect((await friendsView(deps(), null, "match")).need).toBe("match");
  });

  test("online, in a match, or when last seen; online first", async () => {
    for (const id of [2, 3, 4, 5]) {
      friends.request(1, id);
      friends.accept(id, 1);
    }
    friends.request(6, 1);
    presence.mark(2, "a2");
    presence.mark(3, "a3");
    playing.set("a3", { id: 42, endAt: now + 200 });
    now += onlineFor - 1;
    presence.mark(4, "a4");
    now += 2; // 2 was seen just over a minute ago
    const v = await friendsView(deps(), 1);
    expect(v.friends.map((f) => [f.playerId, f.status])).toEqual([
      [4, "online"],
      [3, "match"],
      [2, "offline"],
      [5, "offline"],
    ]);
    expect(v.friends.find((f) => f.playerId === 3)).toMatchObject({ matchId: 42, matchEndAt: 1_000_200 });
    expect(v.friends.find((f) => f.playerId === 5)!.seenAt).toBe(0);
    expect(v.received.map((f) => f.name)).toEqual(["p6"]);
    expect(v.me).toMatchObject({ playerId: 1, name: "p1" });
  });

  test("only invites from friends are shown", async () => {
    friends.request(1, 2);
    friends.accept(2, 1);
    invites = [
      { matchId: 10, from: 2, fromName: "p2", format: Format.Duel, length: Length.Short, lobbyDeadline: now + 300 },
      { matchId: 11, from: 9, fromName: "p9", format: Format.Duel, length: Length.Short, lobbyDeadline: now + 300 },
    ];
    expect((await friendsView(deps(), 1)).invites.map((i) => i.matchId)).toEqual([10]);
  });
});

describe("a match only for friends", () => {
  let saved: string | null = null;
  const gameStore: GameStore = { load: () => saved, save: (json) => (saved = json) };
  const newGames = () => new Games(gameStore, () => now);
  const invite = (to: number[]) => ({ from: 1, fromName: "ana", to, names: to.map((n) => `p${n}`) });
  beforeEach(() => {
    saved = null;
  });

  test("only the friend invited joins, on the other team; it is never listed", () => {
    const g = newGames();
    const id = g.createInvite("ana", Format.Duel, Length.Short, Race.Gnome, invite([2]));
    expect(g.openMatches()).toEqual([]);
    expect(g.view(id).invite).toMatchObject({ from: 1, to: [2], names: ["p2"], team: 1, declined: [] });
    expect(g.invitesFor(2).map((i) => i.matchId)).toEqual([id]);
    expect(g.invitesFor(3)).toEqual([]);
    expect(() => g.join(id, "stranger", Race.Goblin)).toThrow("only for the friends invited");
    expect(() => g.join(id, "stranger", Race.Goblin, -1, 3)).toThrow("only for the friends invited");
    expect(() => g.join(id, "bot", Race.Goblin)).toThrow(); // not invited either
    g.join(id, "bob", Race.Goblin, -1, 2);
    expect(g.view(id).players!.map((p) => p.team)).toEqual([0, 1]);
    expect(g.view(id).status).toBe("starting");
    expect(g.invitesFor(2)).toEqual([]);
  });

  test("a friend joins the inviter's team in a 2v2; bots take the rest once the friend came", () => {
    const g = newGames();
    g.player("botA", true);
    g.player("botB", true);
    const id = g.createInvite("ana", Format.Teams, Length.Short, Race.Gnome, invite([2]));
    expect(() => g.join(id, "botA", Race.Dwarf, 1)).toThrow("waits for the friends invited");
    g.join(id, "bob", Race.Goblin, -1, 2);
    g.join(id, "botA", Race.Dwarf, 1);
    g.join(id, "botB", Race.Sprite, 1);
    expect(g.view(id).players!.map((p) => p.team)).toEqual([0, 0, 1, 1]);
  });

  test("a friend says no: the invite is gone, and a bot may take the seat", () => {
    const g = newGames();
    g.player("botA", true);
    const id = g.createInvite("ana", Format.Duel, Length.Short, Race.Gnome, invite([2]));
    expect(() => g.declineInvite(id, 3)).toThrow("no invite");
    g.declineInvite(id, 2);
    expect(g.view(id).invite!.declined).toEqual([2]);
    expect(g.invitesFor(2)).toEqual([]);
    expect(() => g.join(id, "bob", Race.Goblin, -1, 2)).toThrow("only for the friends invited");
    g.join(id, "botA", Race.Dwarf);
    expect(g.view(id).status).toBe("starting");
  });

  test("the invite closes with the lobby", () => {
    const g = newGames();
    const id = g.createInvite("ana", Format.Duel, Length.Short, Race.Gnome, invite([2]));
    now = g.view(id).lobbyDeadline;
    expect(g.invitesFor(2)).toEqual([]);
  });

  test("what a friend plays now", () => {
    const g = newGames();
    const id = g.createInvite("ana", Format.Duel, Length.Short, Race.Gnome, invite([2]));
    expect(g.playingNow("ana")).toBeNull(); // a lobby is not a match yet
    g.join(id, "bob", Race.Goblin, -1, 2);
    expect(g.playingNow("bob")).toEqual({ id, endAt: g.view(id).endAt });
  });
});

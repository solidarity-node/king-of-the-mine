import { beforeEach, describe, expect, test } from "vitest";
import { BotLevel, MemoryStorage, Race } from "@kingofthemine/core";
import { Campaign, seedLevels } from "../../src/progress/campaign.ts";
import { Challenges } from "../../src/progress/challenges.ts";
import * as M from "../../src/game/match.ts";
import { Homes } from "../../src/accounts/homes.ts";

// The chain in memory: keys bound to players. Email keys the chain does not know yet, with their account's home.
let players: Map<string, number>;
let accountHomes: Map<string, string>;
let up: boolean;
let store: MemoryStorage;
const homes = () =>
  new Homes({
    store,
    chainIdOf: async (a) => {
      if (!up) throw new Error("the chain cannot be reached");
      return players.get(a) ?? null;
    },
    accountHome: (a) => accountHomes.get(a) ?? "",
  });

beforeEach(() => {
  players = new Map();
  accountHomes = new Map();
  up = true;
  store = new MemoryStorage();
});

describe("one home for every key of a player", () => {
  test("a wallet's second device finds the first one's progress", async () => {
    const h = homes();
    players.set("laptop", 7).set("phone", 7);
    expect(await h.settle("laptop")).toBe("laptop");
    expect(await h.settle("phone")).toBe("laptop");
    // Read again without the chain.
    up = false;
    expect(h.of("phone")).toBe("laptop");
    expect(await h.settle("phone")).toBe("laptop");
    expect(h.of("someone-else")).toBe("someone-else");
  });

  test("an email account's keys go to the guest it kept, even one never seen on chain", async () => {
    const h = homes();
    accountHomes.set("key1", "guest").set("key2", "guest");
    expect(await h.settle("key1")).toBe("guest");
    expect(await h.settle("key2")).toBe("guest");
    // The account's player is made on chain later; its keys keep the guest's home, and so does the player.
    players.set("key1", 3);
    accountHomes.delete("key1");
    expect(await h.settle("key1")).toBe("guest");
    players.set("key3", 3);
    expect(await h.settle("key3")).toBe("guest");
  });

  test("the chain down at a key's first session: its own home, until the next one", async () => {
    const h = homes();
    players.set("laptop", 7).set("phone", 7);
    await h.settle("laptop");
    up = false;
    expect(await h.settle("phone")).toBe("phone");
    up = true;
    expect(await h.settle("phone")).toBe("laptop");
  });

  test("the story's stars, the nuggets and the challenges follow the player to another key", async () => {
    const h = homes();
    players.set("laptop", 7).set("phone", 7);
    await h.settle("laptop");
    await h.settle("phone");
    const home = (a: string) => h.of(a);
    const challenges = new Challenges({
      store,
      clock: () => 1_000_000,
      levelOf: () => 1,
      botLevelOf: () => BotLevel.Easy,
      home,
    });
    const campaign = new Campaign({ store, challenges, readChain: null, realm: "r/x", clock: () => 1_000_000, home });
    const start = challenges.view("phone").nuggets;

    // Level 1 cleared on the laptop.
    const def = seedLevels[0]!;
    const m = M.newLevelMatch(
      1,
      1_000_000,
      { address: "laptop", playerId: 1, name: "me", race: Race.Gnome, bot: false },
      def,
    );
    M.join(m, { address: "bot", playerId: 2, name: "bot", race: def.race, bot: true }, -1, 1_000_000);
    m.level!.result = { cleared: true, stars: 2, hoard: 0, value: 0 };
    campaign.settle(m);

    // The phone sees the stars and the nuggets, and level 2 is open there.
    expect((await campaign.view("phone")).best.slice(0, 2)).toEqual([2, 0]);
    expect(challenges.view("phone").nuggets).toBe(start + def.nuggets);
    expect((await campaign.opened("phone", 2)).name).toBe("Dig In");
  });
});

import { beforeEach, describe, expect, test } from "vitest";
import { BotLevel, MemoryStorage, Race } from "@kingofthemine/core";
import { Campaign } from "../../src/progress/campaign.ts";
import { seedLevels } from "../../src/progress/campaignLevels.ts";
import { Challenges } from "../../src/progress/challenges.ts";
import * as MatchEngine from "../../src/game/match.ts";
import { Homes } from "../../src/accounts/homes.ts";

// The chain in memory: keys bound to players. Email keys the chain does not know yet, with their account's home.
let players: Map<string, number>;
let accountHomes: Map<string, string>;
let up: boolean;
let store: MemoryStorage;
const homes = () =>
  new Homes({
    store,
    chainIdOf: async (address) => {
      if (!up) throw new Error("the chain cannot be reached");
      return players.get(address) ?? null;
    },
    accountHome: (address) => accountHomes.get(address) ?? "",
  });

beforeEach(() => {
  players = new Map();
  accountHomes = new Map();
  up = true;
  store = new MemoryStorage();
});

describe("one home for every key of a player", () => {
  test("a wallet's second device finds the first one's progress", async () => {
    const service = homes();
    players.set("laptop", 7).set("phone", 7);
    expect(await service.findHome("laptop")).toBe("laptop");
    expect(await service.findHome("phone")).toBe("laptop");
    // Read again without the chain.
    up = false;
    expect(service.of("phone")).toBe("laptop");
    expect(await service.findHome("phone")).toBe("laptop");
    expect(service.of("someone-else")).toBe("someone-else");
  });

  test("an email account's keys go to the guest it kept, even one never seen on chain", async () => {
    const service = homes();
    accountHomes.set("key1", "guest").set("key2", "guest");
    expect(await service.findHome("key1")).toBe("guest");
    expect(await service.findHome("key2")).toBe("guest");
    // The account's player is made on chain later; its keys keep the guest's home, and so does the player.
    players.set("key1", 3);
    accountHomes.delete("key1");
    expect(await service.findHome("key1")).toBe("guest");
    players.set("key3", 3);
    expect(await service.findHome("key3")).toBe("guest");
  });

  test("the chain down at a key's first session: its own home, until the next one", async () => {
    const service = homes();
    players.set("laptop", 7).set("phone", 7);
    await service.findHome("laptop");
    up = false;
    expect(await service.findHome("phone")).toBe("phone");
    up = true;
    expect(await service.findHome("phone")).toBe("laptop");
  });

  test("the story's stars, the nuggets and the challenges follow the player to another key", async () => {
    const service = homes();
    players.set("laptop", 7).set("phone", 7);
    await service.findHome("laptop");
    await service.findHome("phone");
    const home = (address: string) => service.of(address);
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
    const match = MatchEngine.newLevelMatch(
      1,
      1_000_000,
      { address: "laptop", playerId: 1, name: "me", race: Race.Gnome, bot: false },
      def,
    );
    MatchEngine.join(match, { address: "bot", playerId: 2, name: "bot", race: def.race, bot: true }, -1, 1_000_000);
    match.level!.result = { cleared: true, stars: 2, hoard: 0, value: 0 };
    campaign.countLevel(match);

    // The phone sees the stars and the nuggets, and level 2 is open there.
    expect((await campaign.view("phone")).best.slice(0, 2)).toEqual([2, 0]);
    expect(challenges.view("phone").nuggets).toBe(start + def.nuggets);
    expect((await campaign.opened("phone", 2)).name).toBe("Dig In");
  });
});

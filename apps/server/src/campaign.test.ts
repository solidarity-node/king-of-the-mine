import { beforeEach, describe, expect, test } from "vitest";
import { BotLevel, Race, type KeyValueStorage } from "@clickerwars/core";
import { Campaign, CampaignError, campaignCalls, seedChapters, seedLevels } from "./campaign.ts";
import { Challenges } from "./challenges.ts";
import * as M from "./game/match.ts";

let now = 1_000_000;
const kv = new Map<string, string>();
const store: KeyValueStorage = { get: (k) => kv.get(k) ?? null, set: (k, v) => void kv.set(k, v), remove: (k) => void kv.delete(k) };
const challenges = () => new Challenges({ store, clock: () => now, levelOf: () => 50, botLevelOf: () => BotLevel.Easy });
const campaign = (readChain: (() => Promise<string>) | null = null) => new Campaign({ store, challenges: challenges(), readChain, realm: "gno.land/r/x/campaign/v1", clock: () => now });

beforeEach(() => {
  kv.clear();
  now = 1_000_000;
});

/** A settled story level of alice against a bot, with the result given. */
function settled(n: number, result: { cleared: boolean; stars: number }) {
  const def = seedLevels[n - 1]!;
  const m = M.newLevelMatch(n, now, { address: "alice", playerId: 1, name: "alice", race: Race.Gnome, bot: false }, def);
  M.join(m, { address: "bot", playerId: 2, name: "bot", race: def.race, bot: true }, -1, now);
  m.level!.result = { ...result, hoard: 0, value: 0 };
  return m;
}

describe("story mode", () => {
  test("the first campaign as the realm calls that add it", () => {
    expect(seedLevels).toHaveLength(12);
    expect(campaignCalls({ chapters: [], levels: [] })).toHaveLength(15);
    expect(campaignCalls({ chapters: seedChapters, levels: seedLevels })).toEqual([]);
    const king = seedLevels[11]!;
    expect(campaignCalls({ chapters: seedChapters, levels: seedLevels.slice(0, 11) })).toEqual([
      { func: "AddLevel", args: ["3", "The Deep King", king.line, "2", "2", "240", "100000", String(king.open), String(king.attacks), String(king.botAttacks), "0", "0", "0", ...king.stars.map(String), "40", "deep-delver"] },
    ]);
    // A level tuned on the server is set again on chain, by its number.
    const old = seedLevels.map((l, i) => (i === 4 ? { ...l, target: 12 } : l));
    expect(campaignCalls({ chapters: ["The Crystal", "Rats", "Traps and Trolls"], levels: old }).map((c) => [c.func, c.args[0]])).toEqual([["SetChapter", "2"], ["SetLevel", "5"]]);
  });

  test("a level opens when the one before is cleared; stars and rewards are kept here", async () => {
    const c = campaign();
    const start = challenges().view("alice").nuggets;
    expect((await c.view("alice")).best).toEqual(new Array(12).fill(0));
    expect((await c.opened("alice", 1)).name).toBe("First Swing");
    await expect(c.opened("alice", 2)).rejects.toThrow(new CampaignError("clear level 1 first"));
    await expect(c.opened("alice", 13)).rejects.toThrow("no such level");

    const lost = settled(1, { cleared: false, stars: 0 });
    c.settle(lost);
    expect(lost.level!.result).toMatchObject({ first: false, nuggets: 0, next: 0, best: 0 });

    const won = settled(1, { cleared: true, stars: 2 });
    c.settle(won);
    expect(won.level!.result).toMatchObject({ first: true, nuggets: 10, title: "", next: 2, best: 2 });
    expect(challenges().view("alice").nuggets).toBe(start + 10);
    expect((await c.opened("alice", 2)).name).toBe("Dig In");

    const again = settled(1, { cleared: true, stars: 3 });
    c.settle(again);
    expect(again.level!.result).toMatchObject({ first: false, nuggets: 0, best: 3 });
    expect(challenges().view("alice").nuggets).toBe(start + 10);
    expect((await c.view("alice")).best.slice(0, 2)).toEqual([3, 0]);

    // A boss gives its title.
    const boss = settled(4, { cleared: true, stars: 1 });
    c.settle(boss);
    expect(boss.level!.result).toMatchObject({ first: true, nuggets: 20, title: "crystal-keeper" });
    expect(challenges().view("alice").looks.find((l) => l.id === "crystal-keeper")?.owned).toBe(true);
  });

  test("the levels come from the chain, read again after a minute; the server's copy while it does not answer", async () => {
    let calls = 0;
    const chain = { chapters: ["One"], levels: [{ ...seedLevels[0]!, name: "On Chain" }] };
    const c = campaign(async () => {
      calls++;
      return JSON.stringify(chain);
    });
    expect((await c.view("alice")).levels[0]!.name).toBe("On Chain");
    expect((await c.view("alice")).fromChain).toBe(true);
    now += 30;
    await c.view("alice");
    expect(calls).toBe(1);
    now += 31;
    await c.view("alice");
    expect(calls).toBe(2);

    const down = campaign(async () => {
      throw new Error("chain down");
    });
    const v = await down.view("alice");
    expect([v.fromChain, v.chapters, v.levels.length]).toEqual([false, seedChapters, 12]);
  });
});

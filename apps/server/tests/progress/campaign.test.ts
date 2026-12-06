import { beforeEach, describe, expect, test } from "vitest";
import {
  AnyRace,
  AttackKind,
  BotLevel,
  Building,
  Goal,
  NoChase,
  NoGoal,
  NoTap,
  OpenHeroes,
  OpenInstinct,
  OpenPickaxe,
  Race,
  type KeyValueStorage,
  type LevelDef,
} from "@kingofthemine/core";
import { Campaign, CampaignError, campaignCalls, seedChapters, seedLevels } from "../../src/progress/campaign.ts";
import { lookDefs } from "../../src/progress/challengeDefs.ts";
import { Challenges } from "../../src/progress/challenges.ts";
import * as M from "../../src/game/match.ts";
import { LevelFlags, ModMaxBP, ModMinBP } from "../../src/game/match/story.ts";

let now = 1_000_000;
const kv = new Map<string, string>();
const store: KeyValueStorage = {
  get: (k) => kv.get(k) ?? null,
  set: (k, v) => void kv.set(k, v),
  remove: (k) => void kv.delete(k),
};
const challenges = () =>
  new Challenges({ store, clock: () => now, levelOf: () => 50, botLevelOf: () => BotLevel.Easy });
const campaign = (readChain: (() => Promise<string>) | null = null) =>
  new Campaign({ store, challenges: challenges(), readChain, realm: "gno.land/r/x/campaign/v1", clock: () => now });

beforeEach(() => {
  kv.clear();
  now = 1_000_000;
});

/** A settled story level of alice against a bot, with the result given. */
function settled(n: number, result: { cleared: boolean; stars: number }) {
  const def = seedLevels[n - 1]!;
  const m = M.newLevelMatch(
    n,
    now,
    { address: "alice", playerId: 1, name: "alice", race: Race.Gnome, bot: false },
    def,
  );
  M.join(m, { address: "bot", playerId: 2, name: "bot", race: def.race, bot: true }, -1, now);
  m.level!.result = { ...result, hoard: 0, value: 0 };
  return m;
}

/**
 * Why a level could not be cleared, or not be added to the realm:
 * its goals out of reach of what it opens, or settings the realm refuses.
 * Empty when the level is sound.
 */
function flaws(l: LevelDef, chapters: number): string[] {
  const out: string[] = [];
  const has = (bit: number) => (l.open & bit) !== 0;
  const text = (v: string, max: number) => v.length >= 1 && v.length <= max && /^[A-Za-z0-9 !?,.'\-:]+$/.test(v);
  if (!text(l.name, 32)) out.push("a name of 1 to 32 plain characters");
  if (l.line !== "" && !text(l.line, 96)) out.push("a line of 1 to 96 plain characters");
  if (l.title !== "" && !/^[a-z0-9-]{1,32}$/.test(l.title)) out.push("a title id");
  if (l.chapter < 1 || l.chapter > chapters) out.push("its chapter");
  if (l.seconds < 60 || l.seconds > 900) out.push("60 to 900 seconds");
  if (!(l.stars[0] > 0 && l.stars[0] < l.stars[1] && l.stars[1] < l.stars[2])) out.push("growing stars");
  if ((l.open & ~((1 << 11) - 1)) !== 0 || (l.attacks & ~63) !== 0 || (l.botAttacks & ~63) !== 0)
    out.push("known bits");
  if (l.trolls < 0 || l.trolls > 2) out.push("0 to 2 trolls");
  if (l.you < AnyRace || l.you > Race.Sprite) out.push("a known race");
  for (const bp of [l.tapBP, l.buildBP, l.prodBP, l.botProdBP])
    if (bp < ModMinBP || bp > ModMaxBP) out.push("multipliers in bounds");
  if ((l.flags & ~LevelFlags) !== 0) out.push("known flags");
  if (l.flags & NoTap && (has(OpenPickaxe) || has(OpenInstinct)))
    out.push("no Pickaxe nor Instinct where the crystal is closed");
  if (
    l.flags & NoTap &&
    !(l.open & ((1 << Building.Prospector) | (1 << Building.MineShaft) | (1 << Building.CrystalForge)))
  )
    out.push("a building to mine with where the crystal is closed");
  const reach = (goal: Goal, target: number) => {
    switch (goal) {
      case Goal.HandMined:
        if (l.flags & NoTap) out.push("taps for a goal by hand");
        break;
      case Goal.Prospectors:
        if (!has(1 << Building.Prospector) || target < 1) out.push("Prospectors to own");
        break;
      case Goal.Chase:
        if (l.botAttacks === 0 || target < 1) out.push("intruders to chase");
        if (l.flags & NoChase && !has(1 << Building.GuardPost)) out.push("Guard posts where chasing by hand is closed");
        break;
      case Goal.RaidLoss:
        if (!(l.botAttacks & (1 << AttackKind.Raid))) out.push("raids for a goal about raids");
        break;
      case Goal.Trolls:
        if (target < 1 || target > l.trolls) out.push("as many trolls as the goal");
        break;
      case Goal.WinWithHero:
        if (!has(OpenHeroes)) out.push("heroes for a goal about heroes");
        break;
    }
  };
  reach(l.goal, l.target);
  if (l.goal2 !== NoGoal) {
    if (l.goal2 === l.goal || (l.goal2 === Goal.Win && l.goal === Goal.WinWithHero))
      out.push("a second goal that adds something");
    reach(l.goal2, l.target2);
  }
  return out;
}

describe("story mode", () => {
  test("every level can be cleared with what it opens, and the realm takes it", () => {
    expect(seedChapters.length).toBeLessThanOrEqual(16);
    expect(seedLevels.length).toBeLessThanOrEqual(64);
    expect(seedLevels.map((l) => l.n)).toEqual(seedLevels.map((_, i) => i + 1));
    expect(
      Object.fromEntries(
        seedLevels.map((l) => [l.n, flaws(l, seedChapters.length)] as const).filter(([, f]) => f.length > 0),
      ),
    ).toEqual({});
    // Each chapter ends with its boss, the only level with a title, a title the game knows.
    const titles = new Set(lookDefs.filter((d) => d.kind === "title").map((d) => d.id));
    seedChapters.forEach((_, c) => {
      const levels = seedLevels.filter((l) => l.chapter === c + 1);
      expect(levels.length, `chapter ${c + 1}`).toBeGreaterThan(0);
      expect(
        levels.map((l) => l.title !== ""),
        `chapter ${c + 1}`,
      ).toEqual(levels.map((_, i) => i === levels.length - 1));
      expect(titles.has(levels.at(-1)!.title), levels.at(-1)!.title).toBe(true);
    });
    expect(new Set(seedLevels.map((l) => l.name)).size).toBe(seedLevels.length);
    // The check itself: a goal by hand with the crystal closed, a chase with nothing to chase.
    expect(flaws({ ...seedLevels[0]!, flags: NoTap }, 3)).toContain("taps for a goal by hand");
    expect(flaws({ ...seedLevels[0]!, goal: Goal.Chase, target: 5 }, 3)).toContain("intruders to chase");
  });

  test("the first campaign as the realm calls that add it", () => {
    expect(campaignCalls({ chapters: [], levels: [] })).toHaveLength(seedChapters.length + seedLevels.length);
    expect(campaignCalls({ chapters: seedChapters, levels: seedLevels })).toEqual([]);
    const king = seedLevels[11]!;
    expect(campaignCalls({ chapters: seedChapters, levels: seedLevels.slice(0, 11) })[0]).toEqual({
      func: "AddLevel",
      args: [
        `chapter=3;name=The Deep King;line=${king.line};race=${king.race};bot=${king.bot};seconds=${king.seconds};` +
          `stock=${king.stock};open=${king.open};attacks=${king.attacks};botAttacks=${king.botAttacks};` +
          `trolls=${king.trolls};goal=0;target=0;stars=${king.stars[0]},${king.stars[1]},${king.stars[2]};` +
          `nuggets=${king.nuggets};title=${king.title};you=${king.you};tapBP=${king.tapBP};buildBP=${king.buildBP};` +
          `prodBP=${king.prodBP};botProdBP=${king.botProdBP};botStock=${king.botStock};flags=${king.flags};` +
          `goal2=${king.goal2};target2=${king.target2}`,
      ],
    });
    // A chain whose realm predates the rules reads them as neutral: nothing to set.
    const bare = seedLevels.map(
      ({ you, tapBP, buildBP, prodBP, botProdBP, botStock, flags, goal2, target2, ...rest }) => rest,
    );
    const neutral = seedLevels.filter(
      (l) =>
        l.you === -1 &&
        l.tapBP === 10_000 &&
        l.buildBP === 10_000 &&
        l.prodBP === 10_000 &&
        l.botProdBP === 10_000 &&
        l.botStock === l.stock &&
        l.flags === 0 &&
        l.goal2 === -1,
    );
    expect(campaignCalls({ chapters: seedChapters, levels: bare as typeof seedLevels }).length).toBe(
      seedLevels.length - neutral.length,
    );
    // A level tuned on the server is set again on chain, by its number.
    const old = seedLevels.map((l, i) => (i === 4 ? { ...l, target: 12 } : l));
    expect(
      campaignCalls({ chapters: seedChapters.map((c, i) => (i === 1 ? "Rats" : c)), levels: old }).map((c) => [
        c.func,
        c.args[0],
      ]),
    ).toEqual([
      ["SetChapter", "2"],
      ["SetLevel", "5"],
    ]);
  });

  test("a level opens when the one before is cleared; stars and rewards are kept here", async () => {
    const c = campaign();
    const start = challenges().view("alice").nuggets;
    expect((await c.view("alice")).best).toEqual(new Array(seedLevels.length).fill(0));
    expect((await c.opened("alice", 1)).name).toBe("First Swing");
    expect((await c.view("alice")).open.slice(0, 3)).toEqual([true, false, false]);
    await expect(c.opened("alice", 2)).rejects.toThrow(new CampaignError("clear level 1 first"));
    await expect(c.opened("alice", seedLevels.length + 1)).rejects.toThrow("no such level");

    const lost = settled(1, { cleared: false, stars: 0 });
    c.settle(lost);
    expect(lost.level!.result).toMatchObject({ first: false, nuggets: 0, next: 0, best: 0 });

    const won = settled(1, { cleared: true, stars: 2 });
    c.settle(won);
    expect(won.level!.result).toMatchObject({ first: true, nuggets: 10, title: "", next: 2, best: 2 });
    expect(challenges().view("alice").nuggets).toBe(start + 10);
    expect((await c.opened("alice", 2)).name).toBe("Dig In");
    expect((await c.view("alice")).open.slice(0, 3)).toEqual([true, true, false]);

    const again = settled(1, { cleared: true, stars: 3 });
    c.settle(again);
    expect(again.level!.result).toMatchObject({ first: false, nuggets: 0, best: 3 });
    expect(challenges().view("alice").nuggets).toBe(start + 10);
    expect((await c.view("alice")).best.slice(0, 2)).toEqual([3, 0]);

    // A boss gives its title.
    const boss = settled(4, { cleared: true, stars: 1 });
    c.settle(boss);
    expect(boss.level!.result).toMatchObject({ first: true, nuggets: 20, title: "crystal-keeper" });
    expect(
      challenges()
        .view("alice")
        .looks.find((l) => l.id === "crystal-keeper")?.owned,
    ).toBe(true);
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
    expect([v.fromChain, v.chapters, v.levels.length]).toEqual([false, seedChapters, seedLevels.length]);
  });
});

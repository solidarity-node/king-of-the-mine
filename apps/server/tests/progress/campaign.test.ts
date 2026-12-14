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
import { Campaign, CampaignError, campaignCalls } from "../../src/progress/campaign.ts";
import { seedChapters, seedLevels } from "../../src/progress/campaignLevels.ts";
import { lookDefs } from "../../src/progress/challengeDefs.ts";
import { Challenges } from "../../src/progress/challenges.ts";
import * as MatchEngine from "../../src/game/match.ts";
import { LevelFlags, ModMaxBP, ModMinBP } from "../../src/game/match/story.ts";

let now = 1_000_000;
const kv = new Map<string, string>();
const store: KeyValueStorage = {
  get: (key) => kv.get(key) ?? null,
  set: (key, value) => void kv.set(key, value),
  remove: (key) => void kv.delete(key),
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
function settled(levelNumber: number, result: { cleared: boolean; stars: number }) {
  const def = seedLevels[levelNumber - 1]!;
  const match = MatchEngine.newLevelMatch(
    levelNumber,
    now,
    { address: "alice", playerId: 1, name: "alice", race: Race.Gnome, bot: false },
    def,
  );
  MatchEngine.join(match, { address: "bot", playerId: 2, name: "bot", race: def.race, bot: true }, -1, now);
  match.level!.result = { ...result, hoard: 0, value: 0 };
  return match;
}

/**
 * Why a level could not be cleared, or not be added to the realm:
 * its goals out of reach of what it opens, or settings the realm refuses.
 * Empty when the level is sound.
 */
function flaws(level: LevelDef, chapters: number): string[] {
  const out: string[] = [];
  const has = (bit: number) => (level.open & bit) !== 0;
  const text = (value: string, max: number) =>
    value.length >= 1 && value.length <= max && /^[A-Za-z0-9 !?,.'\-:]+$/.test(value);
  if (!text(level.name, 32)) out.push("a name of 1 to 32 plain characters");
  if (level.line !== "" && !text(level.line, 96)) out.push("a line of 1 to 96 plain characters");
  if (level.title !== "" && !/^[a-z0-9-]{1,32}$/.test(level.title)) out.push("a title id");
  if (level.chapter < 1 || level.chapter > chapters) out.push("its chapter");
  if (level.seconds < 60 || level.seconds > 900) out.push("60 to 900 seconds");
  if (!(level.stars[0] > 0 && level.stars[0] < level.stars[1] && level.stars[1] < level.stars[2]))
    out.push("growing stars");
  if ((level.open & ~((1 << 11) - 1)) !== 0 || (level.attacks & ~63) !== 0 || (level.botAttacks & ~63) !== 0) {
    out.push("known bits");
  }
  if (level.trolls < 0 || level.trolls > 2) out.push("0 to 2 trolls");
  if (level.you < AnyRace || level.you > Race.Sprite) out.push("a known race");
  for (const bp of [level.tapBP, level.buildBP, level.prodBP, level.botProdBP]) {
    if (bp < ModMinBP || bp > ModMaxBP) out.push("multipliers in bounds");
  }
  if ((level.flags & ~LevelFlags) !== 0) out.push("known flags");
  if (level.flags & NoTap && (has(OpenPickaxe) || has(OpenInstinct))) {
    out.push("no Pickaxe nor Instinct where the crystal is closed");
  }
  if (
    level.flags & NoTap &&
    !(level.open & ((1 << Building.Prospector) | (1 << Building.MineShaft) | (1 << Building.CrystalForge)))
  ) {
    out.push("a building to mine with where the crystal is closed");
  }
  const reach = (goal: Goal, target: number) => {
    switch (goal) {
      case Goal.HandMined:
        if (level.flags & NoTap) out.push("taps for a goal by hand");
        break;
      case Goal.Prospectors:
        if (!has(1 << Building.Prospector) || target < 1) out.push("Prospectors to own");
        break;
      case Goal.Chase:
        if (level.botAttacks === 0 || target < 1) out.push("intruders to chase");
        if (level.flags & NoChase && !has(1 << Building.GuardPost))
          out.push("Guard posts where chasing by hand is closed");
        break;
      case Goal.RaidLoss:
        if (!(level.botAttacks & (1 << AttackKind.Raid))) out.push("raids for a goal about raids");
        break;
      case Goal.Trolls:
        if (target < 1 || target > level.trolls) out.push("as many trolls as the goal");
        break;
      case Goal.WinWithHero:
        if (!has(OpenHeroes)) out.push("heroes for a goal about heroes");
        break;
    }
  };
  reach(level.goal, level.target);
  if (level.goal2 !== NoGoal) {
    if (level.goal2 === level.goal || (level.goal2 === Goal.Win && level.goal === Goal.WinWithHero)) {
      out.push("a second goal that adds something");
    }
    reach(level.goal2, level.target2);
  }
  return out;
}

describe("story mode", () => {
  test("every level can be cleared with what it opens, and the realm takes it", () => {
    expect(seedChapters.length).toBeLessThanOrEqual(16);
    expect(seedLevels.length).toBeLessThanOrEqual(64);
    expect(seedLevels.map((level) => level.n)).toEqual(seedLevels.map((_, i) => i + 1));
    expect(
      Object.fromEntries(
        seedLevels
          .map((level) => [level.n, flaws(level, seedChapters.length)] as const)
          .filter(([, found]) => found.length > 0),
      ),
    ).toEqual({});
    // Each chapter ends with its boss, the only level with a title, a title the game knows.
    const titles = new Set(lookDefs.filter((look) => look.kind === "title").map((look) => look.id));
    seedChapters.forEach((_, chapter) => {
      const levels = seedLevels.filter((level) => level.chapter === chapter + 1);
      expect(levels.length, `chapter ${chapter + 1}`).toBeGreaterThan(0);
      expect(
        levels.map((level) => level.title !== ""),
        `chapter ${chapter + 1}`,
      ).toEqual(levels.map((_, i) => i === levels.length - 1));
      expect(titles.has(levels.at(-1)!.title), levels.at(-1)!.title).toBe(true);
    });
    expect(new Set(seedLevels.map((level) => level.name)).size).toBe(seedLevels.length);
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
      (level) =>
        level.you === -1 &&
        level.tapBP === 10_000 &&
        level.buildBP === 10_000 &&
        level.prodBP === 10_000 &&
        level.botProdBP === 10_000 &&
        level.botStock === level.stock &&
        level.flags === 0 &&
        level.goal2 === -1,
    );
    expect(campaignCalls({ chapters: seedChapters, levels: bare as typeof seedLevels }).length).toBe(
      seedLevels.length - neutral.length,
    );
    // A level tuned on the server is set again on chain, by its number.
    const old = seedLevels.map((level, i) => (i === 4 ? { ...level, target: 12 } : level));
    expect(
      campaignCalls({ chapters: seedChapters.map((call, i) => (i === 1 ? "Rats" : call)), levels: old }).map((call) => [
        call.func,
        call.args[0],
      ]),
    ).toEqual([
      ["SetChapter", "2"],
      ["SetLevel", "5"],
    ]);
  });

  test("a level opens when the one before is cleared; stars and rewards are kept here", async () => {
    const service = campaign();
    const start = challenges().view("alice").nuggets;
    expect((await service.view("alice")).best).toEqual(new Array(seedLevels.length).fill(0));
    expect((await service.opened("alice", 1)).name).toBe("First Swing");
    expect((await service.view("alice")).open.slice(0, 3)).toEqual([true, false, false]);
    await expect(service.opened("alice", 2)).rejects.toThrow(new CampaignError("clear level 1 first"));
    await expect(service.opened("alice", seedLevels.length + 1)).rejects.toThrow("no such level");

    const lost = settled(1, { cleared: false, stars: 0 });
    service.countLevel(lost);
    expect(lost.level!.result).toMatchObject({ first: false, nuggets: 0, next: 0, best: 0 });

    const won = settled(1, { cleared: true, stars: 2 });
    service.countLevel(won);
    expect(won.level!.result).toMatchObject({ first: true, nuggets: 5, title: "", next: 2, best: 2 });
    expect(challenges().view("alice").nuggets).toBe(start + 5);
    expect((await service.opened("alice", 2)).name).toBe("Dig In");
    expect((await service.view("alice")).open.slice(0, 3)).toEqual([true, true, false]);

    const again = settled(1, { cleared: true, stars: 3 });
    service.countLevel(again);
    expect(again.level!.result).toMatchObject({ first: false, nuggets: 0, best: 3 });
    expect(challenges().view("alice").nuggets).toBe(start + 5);
    expect((await service.view("alice")).best.slice(0, 2)).toEqual([3, 0]);

    // A boss gives its title.
    const boss = settled(4, { cleared: true, stars: 1 });
    service.countLevel(boss);
    expect(boss.level!.result).toMatchObject({ first: true, nuggets: 15, title: "crystal-keeper" });
    expect(
      challenges()
        .view("alice")
        .looks.find((level) => level.id === "crystal-keeper")?.owned,
    ).toBe(true);
  });

  test("the levels come from the chain, read again after a minute; the server's copy while it does not answer", async () => {
    let calls = 0;
    const chain = { chapters: ["One"], levels: [{ ...seedLevels[0]!, name: "On Chain" }] };
    const service = campaign(async () => {
      calls++;
      return JSON.stringify(chain);
    });
    expect((await service.view("alice")).levels[0]!.name).toBe("On Chain");
    expect((await service.view("alice")).fromChain).toBe(true);
    now += 30;
    await service.view("alice");
    expect(calls).toBe(1);
    now += 31;
    chain.levels[0]!.name = "Changed";
    // Older than a minute: the levels at hand at once, the chain read behind them.
    expect((await service.view("alice")).levels[0]!.name).toBe("On Chain");
    expect(calls).toBe(2);
    await new Promise((done) => setTimeout(done, 0));
    expect((await service.view("alice")).levels[0]!.name).toBe("Changed");

    const down = campaign(async () => {
      throw new Error("chain down");
    });
    const shown = await down.view("alice");
    expect([shown.fromChain, shown.chapters, shown.levels.length]).toEqual([false, seedChapters, seedLevels.length]);
  });

  test("a level starts without waiting for a slow chain, which is read once at a time", async () => {
    const chain = { chapters: ["One"], levels: [{ ...seedLevels[0]!, name: "On Chain" }] };
    const answers: ((json: string) => void)[] = [];
    const service = campaign(() => new Promise<string>((answer) => answers.push(answer)));
    // The very first call waits for the chain: there is nothing else to show yet.
    const first = service.view("alice");
    const second = service.view("alice");
    expect(answers).toHaveLength(1);
    answers[0]!(JSON.stringify(chain));
    expect([(await first).levels[0]!.name, (await second).levels[0]!.name]).toEqual(["On Chain", "On Chain"]);

    // A minute later the chain hangs: the level opens anyway, and one read waits for it.
    now += 61;
    expect((await service.opened("alice", 1)).name).toBe("On Chain");
    expect((await service.opened("alice", 1)).name).toBe("On Chain");
    expect(answers).toHaveLength(2);

    // After the admin changed the levels, the next call waits for a new read, never the one before.
    service.forget();
    const after = service.view("alice");
    expect(answers).toHaveLength(3);
    answers[1]!(JSON.stringify({ chapters: ["One"], levels: [{ ...seedLevels[0]!, name: "Old" }] }));
    answers[2]!(JSON.stringify({ chapters: ["One"], levels: [{ ...seedLevels[0]!, name: "New" }] }));
    expect((await after).levels[0]!.name).toBe("New");
    expect((await service.view("alice")).levels[0]!.name).toBe("New");
  });
});

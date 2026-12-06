import {
  AttackKind,
  Building,
  Goal,
  neutralRules,
  NoGoal,
  NoTap,
  OpenHeroes,
  Race,
  type CampaignView,
  type LevelDef,
  type MatchCampaign,
} from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  goalProgress,
  goalText,
  inSentence,
  levelState,
  rulesOf,
  secondGoal,
  twistsOf,
} from "../../src/story/goals.ts";

const level = (fields: Partial<LevelDef>): LevelDef => ({
  n: 1,
  chapter: 1,
  name: "First steps",
  line: "",
  race: 0,
  bot: 0,
  seconds: 120,
  stock: 100_000,
  open: 1 << Building.Prospector,
  attacks: 0,
  botAttacks: 0,
  trolls: 0,
  goal: Goal.Win,
  target: 0,
  stars: [0, 0, 0],
  nuggets: 10,
  title: "",
  ...neutralRules(100_000),
  ...fields,
});

describe("goals", () => {
  it("words each goal", () => {
    expect(goalText({ goal: Goal.HandMined, target: 50_000, botAttacks: 0 })).toBe("Mine 50 gems by hand");
    expect(goalText({ goal: Goal.Prospectors, target: 6, botAttacks: 0 })).toBe("Own 6 Prospectors");
    expect(goalText({ goal: Goal.Chase, target: 5, botAttacks: 1 << AttackKind.Rats })).toBe("Chase 5 rats");
    expect(goalText({ goal: Goal.Chase, target: 2, botAttacks: 1 << AttackKind.Trap })).toBe("Clear 2 traps");
    expect(goalText({ goal: Goal.Trolls, target: 1, botAttacks: 0 })).toBe("Knock out 1 troll");
    expect(goalText({ goal: Goal.Trolls, target: 2, botAttacks: 0 })).toBe("Knock out 2 trolls");
    expect(goalText({ goal: Goal.Win, target: 0, botAttacks: 0 })).toBe("Win the duel");
    expect(inSentence("Own 6 Prospectors")).toBe("own 6 Prospectors");
  });

  it("reads a second goal, when there is one", () => {
    expect(secondGoal({ goal2: NoGoal, botAttacks: 0 })).toBeNull();
    expect(secondGoal({ goal2: Goal.Trolls, target2: 1, botAttacks: 0 })).toEqual({
      goal: Goal.Trolls,
      target: 1,
      value: 0,
      botAttacks: 0,
      reached: false,
    });
    // Whether it is reached is the server's word.
    expect(secondGoal({ goal2: Goal.Trolls, target2: 1, botAttacks: 0, reached2: true })?.reached).toBe(true);
  });

  it("says how far the player is", () => {
    const campaign = (fields: Partial<MatchCampaign>) => ({ value: 0, target: 0, ...fields }) as MatchCampaign;
    expect(goalProgress(campaign({ goal: Goal.HandMined, value: 12_000, target: 50_000 }))).toBe("12 / 50");
    expect(goalProgress(campaign({ goal: Goal.Win }))).toBe("");
    expect(goalProgress(campaign({ goal: Goal.WinWithHero, value: 1 }))).toBe("hero hired");
    expect(goalProgress(campaign({ goal: Goal.Prospectors, value: 2, target: 6 }))).toBe("2 / 6");
  });
});

describe("rules", () => {
  it("puts a level's twists in chips", () => {
    const rules = { ...neutralRules(100_000), you: Race.Goblin, tapBP: 20_000, buildBP: 5000, flags: NoTap };
    expect(twistsOf(rules, 100_000)).toEqual([
      { kind: "must", text: "Play as Gem Slimes" },
      { kind: "bonus", text: "Taps ×2" },
      { kind: "bonus", text: "Buildings ÷2" },
      { kind: "ban", text: "No tapping" },
    ]);
    expect(twistsOf({ ...neutralRules(100_000), prodBP: 12_500, botStock: 50_000 }, 100_000)).toEqual([
      { kind: "bonus", text: "Production +25%" },
      { kind: "bonus", text: "They start with 50" },
    ]);
  });

  it("lists what differs from a normal match", () => {
    expect(rulesOf(level({}))).toEqual(["Prospectors only", "They don't attack", "You can't attack"]);
    expect(
      rulesOf(
        level({
          open: (1 << Building.Prospector) | (1 << Building.MineShaft) | OpenHeroes,
          botAttacks: 1 << AttackKind.Raid,
          attacks: 1 << AttackKind.Trap,
          trolls: 2,
        }),
      ),
    ).toEqual(["Heroes open", "They raid", "Traps only for you", "2 trolls"]);
  });
});

describe("the map", () => {
  const campaign = (best: number[], open: boolean[]) => ({ best, open }) as CampaignView;

  it("shows a level open when the server says so, and done once it has a star", () => {
    expect(levelState(null, level({ n: 1 }))).toBe("locked");
    expect(levelState(campaign([0, 0], [true, false]), level({ n: 1 }))).toBe("current");
    expect(levelState(campaign([2, 0], [true, true]), level({ n: 1 }))).toBe("done");
    expect(levelState(campaign([2, 0], [true, true]), level({ n: 2 }))).toBe("current");
    expect(levelState(campaign([0, 0, 0], [true, false, false]), level({ n: 3 }))).toBe("locked");
  });
});

// The words of the story mode: what clears a level, its rules, and how
// far the player is. The levels are read from the campaign realm through the
// server; these functions only put its settings into words.
import {
  AnyRace,
  AttackKind,
  Building,
  Goal,
  NeutralBP,
  NoChase,
  NoGoal,
  NoTap,
  OpenHeroes,
  type CampaignView,
  type LevelDef,
  type LevelRules,
  type MatchCampaign,
} from "@kingofthemine/core";
import { gems, raceName, wholePercent } from "../lib/names.ts";

const bit = (index: number) => 1 << index;

/** The intruders a level's bot sends, in one word, for its goal. */
function intruders(level: { botAttacks: number }): string {
  if (level.botAttacks === bit(AttackKind.Rats)) return "rats";
  if (level.botAttacks === bit(AttackKind.Trap)) return "traps";
  if (level.botAttacks === bit(AttackKind.Raid)) return "thieves";
  return "intruders";
}

/** What clears a level, in words. */
export function goalText(level: { goal: Goal; target: number; botAttacks: number }): string {
  switch (level.goal) {
    case Goal.HandMined:
      return `Mine ${gems(level.target)} gems by hand`;
    case Goal.Prospectors:
      return `Own ${level.target} Prospectors`;
    case Goal.Chase:
      return `${intruders(level) === "traps" ? "Clear" : "Chase"} ${level.target} ${intruders(level)}`;
    case Goal.RaidLoss:
      return `Lose less than ${gems(level.target)} gems to raids`;
    case Goal.Trolls:
      return `Knock out ${level.target} troll${level.target > 1 ? "s" : ""}`;
    case Goal.WinWithHero:
      return "Hire a hero and win";
    default:
      return "Win the duel";
  }
}

/** A goal's words inside a sentence: "Knock out 1 troll" becomes "knock out 1 troll", "Own 6 Prospectors" keeps its Prospectors. */
export const inSentence = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** A level's second goal as a goal of its own, to word it like the first; null without one. */
export function secondGoal(level: {
  goal2?: Goal | typeof NoGoal;
  target2?: number;
  value2?: number;
  reached2?: boolean;
  botAttacks: number;
}): { goal: Goal; target: number; value: number; reached: boolean; botAttacks: number } | null {
  if (level.goal2 === undefined || level.goal2 === NoGoal) return null;
  return {
    goal: level.goal2,
    target: level.target2 ?? 0,
    value: level.value2 ?? 0,
    reached: level.reached2 ?? false,
    botAttacks: level.botAttacks,
  };
}

/** How far the player is towards the goal, in words, during the level. */
export function goalProgress(campaign: MatchCampaign): string {
  switch (campaign.goal) {
    case Goal.HandMined:
      return `${gems(campaign.value)} / ${gems(campaign.target)}`;
    case Goal.RaidLoss:
      return `lost ${gems(campaign.value)} of ${gems(campaign.target)}`;
    case Goal.Win:
      return "";
    case Goal.WinWithHero:
      return campaign.value > 0 ? "hero hired" : "no hero yet";
    default:
      return `${campaign.value} / ${campaign.target}`;
  }
}

/** One of a level's rules, for its chip: what helps, what hurts, what is closed, what is required. */
export interface Twist {
  kind: "bonus" | "malus" | "ban" | "must";
  text: string;
}

/** A level's multiplier in basis points, in words: "×2", "÷2", or a change in percent, "+25 %". */
function multiplierText(bp: number): string {
  if (bp > NeutralBP && bp % NeutralBP === 0) return `×${bp / NeutralBP}`;
  if (bp < NeutralBP && NeutralBP % bp === 0) return `÷${NeutralBP / bp}`;
  return `${bp > NeutralBP ? "+" : "−"}${wholePercent(Math.abs(bp - NeutralBP))}`;
}

/** What a level's rules change from a plain duel, in chips; `stock` is the player's starting stock, to compare the bot's. */
export function twistsOf(rules: LevelRules, stock: number): Twist[] {
  const out: Twist[] = [];
  if (rules.you !== AnyRace) out.push({ kind: "must", text: `You play as ${raceName(rules.you, "")}` });
  if (rules.tapBP !== NeutralBP)
    out.push({ kind: rules.tapBP > NeutralBP ? "bonus" : "malus", text: `Taps ${multiplierText(rules.tapBP)}` });
  if (rules.buildBP !== NeutralBP)
    out.push({
      kind: rules.buildBP < NeutralBP ? "bonus" : "malus",
      text: `Building prices ${multiplierText(rules.buildBP)}`,
    });
  if (rules.prodBP !== NeutralBP)
    out.push({
      kind: rules.prodBP > NeutralBP ? "bonus" : "malus",
      text: `Production ${multiplierText(rules.prodBP)}`,
    });
  if (rules.botProdBP !== NeutralBP)
    out.push({
      kind: rules.botProdBP < NeutralBP ? "bonus" : "malus",
      text: `Their production ${multiplierText(rules.botProdBP)}`,
    });
  // The bot's starting stock against the player's: whoever starts with more has a head start.
  if (rules.botStock > stock) out.push({ kind: "malus", text: `Their head start +${gems(rules.botStock - stock)}` });
  if (rules.botStock < stock) out.push({ kind: "bonus", text: `Your head start +${gems(stock - rules.botStock)}` });
  if (rules.flags & NoTap) out.push({ kind: "ban", text: "No tapping" });
  if (rules.flags & NoChase) out.push({ kind: "ban", text: "No chasing" });
  return out;
}

/** What the level's bot sends, in short words. */
function theirAttacks(level: LevelDef): string {
  if (level.botAttacks === 0) return "They don't attack";
  switch (intruders(level)) {
    case "rats":
      return "They send rats";
    case "traps":
      return "They set traps";
    case "thieves":
      return "They raid";
    default:
      return "They attack";
  }
}

/** The rules of a level that differ from a normal match, in short words. */
export function rulesOf(level: LevelDef): string[] {
  const out: string[] = [];
  const builds = [Building.Prospector, Building.MineShaft, Building.CrystalForge].filter(
    (building) => level.open & bit(building),
  );
  if (builds.length === 0) out.push("Tap only");
  else if (builds.length === 1) out.push("Prospectors only");
  if (level.open & bit(Building.Strongbox)) out.push("Strongboxes open");
  if (level.open & bit(Building.GuardPost)) out.push("Guard posts open");
  if (level.open & OpenHeroes) out.push("Heroes open");
  out.push(theirAttacks(level));
  if (level.attacks === 0) out.push("You can't attack");
  else if (level.attacks === bit(AttackKind.Trap)) out.push("Traps only for you");
  else out.push("You attack too");
  if (level.trolls > 0) out.push(level.trolls > 1 ? `${level.trolls} trolls` : "A troll");
  return out;
}

/** A level on the map: cleared, the next to play, or still closed. */
export type LevelState = "done" | "current" | "locked";

/** Where a level stands: done once it has a star, current when the server says it is open, locked otherwise. */
export function levelState(view: CampaignView | null, level: LevelDef): LevelState {
  if (!view) return "locked";
  if ((view.best[level.n - 1] ?? 0) > 0) return "done";
  return view.open[level.n - 1] ? "current" : "locked";
}

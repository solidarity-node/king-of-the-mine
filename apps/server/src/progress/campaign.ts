// The story mode: levels played alone against a
// bot. The levels' settings live on chain, in the campaign realm; the server
// reads them, plays the levels with its referee and bots, and keeps each
// player's stars here, with the nuggets and titles of the first clears. A
// story level writes no result and no Elo on chain; it gives experience like
// any match, which reaches the chain with the player's next ranked result. The first
// campaign, which the server adds to the realm and plays without the chain,
// is in campaignLevels.ts.

import {
  type CampaignView,
  type KeyValueStorage,
  type LevelDef,
  type LevelRules,
  messageOf,
  neutralRules,
} from "@kingofthemine/core";
import { DomainError } from "../errors.ts";
import type { MatchState } from "../game/match.ts";
import { arrayOf, isNumber, isString, objectOf, optional, parseJson } from "../shape.ts";
import { seedChapters, seedLevels } from "./campaignLevels.ts";
import type { Challenges } from "./challenges.ts";

/** The keys of a level's settings, in the order the realm lists them (`LevelsJSON`). */
const settingKeys = [
  "chapter",
  "name",
  "line",
  "race",
  "bot",
  "seconds",
  "stock",
  "open",
  "attacks",
  "botAttacks",
  "trolls",
  "goal",
  "target",
  "stars",
  "nuggets",
  "title",
  "you",
  "tapBP",
  "buildBP",
  "prodBP",
  "botProdBP",
  "botStock",
  "flags",
  "goal2",
  "target2",
] as const satisfies ReadonlyArray<keyof LevelDef>;

/**
 * A level's settings as AddLevel reads them, and SetLevel after the level
 * number: "key=value" pairs separated by ";", the stars by ",". The texts
 * hold no ";" (the realm refuses it).
 */
const levelSettings = (level: LevelDef) =>
  settingKeys.map((key) => `${key}=${key === "stars" ? level.stars.join(",") : level[key]}`).join(";");

/** The fields of a level's rules and second goal, which a realm deployed before them leaves out. */
type RuleKey = keyof LevelRules | "goal2" | "target2";

/** A level as the realm lists it: its rules may be missing. */
export type ChainLevel = Omit<LevelDef, RuleKey> & Partial<Pick<LevelDef, RuleKey>>;

/** A level read from the chain, its rules neutral where the realm leaves them out (one deployed before them). */
export function withRules(level: ChainLevel): LevelDef {
  const neutral = neutralRules(level.stock);
  return {
    ...level,
    you: level.you ?? neutral.you,
    tapBP: level.tapBP ?? neutral.tapBP,
    buildBP: level.buildBP ?? neutral.buildBP,
    prodBP: level.prodBP ?? neutral.prodBP,
    botProdBP: level.botProdBP ?? neutral.botProdBP,
    botStock: level.botStock ?? neutral.botStock,
    flags: level.flags ?? neutral.flags,
    goal2: level.goal2 ?? neutral.goal2,
    target2: level.target2 ?? neutral.target2,
  };
}

/** Three stars' hoards. */
const isStars = (value: unknown): value is [number, number, number] =>
  Array.isArray(value) && value.length === 3 && value.every(isNumber);

/** The realm's LevelsJSON(): its chapters and levels. */
export const isCampaignJson = objectOf({
  chapters: arrayOf(isString),
  levels: arrayOf(
    objectOf({
      n: isNumber,
      chapter: isNumber,
      name: isString,
      line: isString,
      race: isNumber,
      bot: isNumber,
      seconds: isNumber,
      stock: isNumber,
      open: isNumber,
      attacks: isNumber,
      botAttacks: isNumber,
      trolls: isNumber,
      goal: isNumber,
      target: isNumber,
      stars: isStars,
      nuggets: isNumber,
      title: isString,
      you: optional(isNumber),
      tapBP: optional(isNumber),
      buildBP: optional(isNumber),
      prodBP: optional(isNumber),
      botProdBP: optional(isNumber),
      botStock: optional(isNumber),
      flags: optional(isNumber),
      goal2: optional(isNumber),
      target2: optional(isNumber),
    }),
  ),
});

/**
 * The realm calls that bring the chain's campaign to the seed one: the
 * chapters and levels missing, then the levels whose settings changed.
 */
export function campaignCalls(chain: {
  chapters: string[];
  levels: ChainLevel[];
}): Array<{ func: string; args: string[] }> {
  const calls: Array<{ func: string; args: string[] }> = [];
  seedChapters.forEach((name, i) => {
    if (i >= chain.chapters.length) calls.push({ func: "AddChapter", args: [name] });
    else if (chain.chapters[i] !== name) calls.push({ func: "SetChapter", args: [String(i + 1), name] });
  });
  seedLevels.forEach((seed, i) => {
    const onChain = chain.levels[i];
    const have = onChain && withRules(onChain);
    if (!have) calls.push({ func: "AddLevel", args: [levelSettings(seed)] });
    else if (levelSettings(have) !== levelSettings(seed)) {
      calls.push({ func: "SetLevel", args: [String(seed.n), levelSettings(seed)] });
    }
  });
  return calls;
}

export class CampaignError extends DomainError {}

/** Whether a player with these best stars by level may play a level: the first, and each one after a level cleared. */
const isOpen = (best: number[], levelNumber: number) => levelNumber === 1 || (best[levelNumber - 2] ?? 0) > 0;

export interface CampaignDeps {
  store: KeyValueStorage;
  challenges: Challenges;
  /** The realm's LevelsJSON(), or null when the chain is not connected. */
  readChain: (() => Promise<string>) | null;
  realm: string;
  /** Seconds the levels read from the chain are kept. */
  cacheFor?: number;
  clock: () => number;
  /** The address under which a key's progress is kept: the same for every key of a player (homes.ts). The key itself when left out. */
  home?: (address: string) => string;
}

interface Levels {
  chapters: string[];
  levels: LevelDef[];
  fromChain: boolean;
  at: number;
}

export class Campaign {
  private cached: Levels | null = null;
  /** The read of the chain on its way, so that one runs at a time. */
  private reading: Promise<Levels> | null = null;

  constructor(private readonly deps: CampaignDeps) {}

  /**
   * The levels: the chain's; the server's own copy while the chain does not
   * answer or has none yet. Only the first call waits for the chain: once the
   * levels are older than a minute, a call answers with them at once and
   * reads the chain again behind, so starting a level never waits for a
   * slow node.
   */
  async levels(): Promise<Levels> {
    if (!this.cached) return this.readAgain();
    if (this.deps.clock() - this.cached.at >= (this.deps.cacheFor ?? 60)) void this.readAgain();
    return this.cached;
  }

  /** Reads the chain, or joins the read on its way. Never fails. */
  private readAgain(): Promise<Levels> {
    if (this.reading) return this.reading;
    const reading = this.readChain().then((fresh) => {
      // A forget() during the read leaves its levels out: they may be the old ones.
      if (this.reading === reading) {
        this.cached = fresh;
        this.reading = null;
      }
      return fresh;
    });
    this.reading = reading;
    return reading;
  }

  private async readChain(): Promise<Levels> {
    const now = this.deps.clock();
    if (this.deps.readChain) {
      try {
        const onChain = parseJson(await this.deps.readChain(), isCampaignJson, "the realm's LevelsJSON()");
        if (onChain.levels.length > 0) {
          return { chapters: onChain.chapters, levels: onChain.levels.map(withRules), fromChain: true, at: now };
        }
      } catch (err) {
        console.warn(`campaign: ${messageOf(err)}; playing the server's copy`);
      }
    }
    return { chapters: seedChapters, levels: seedLevels, fromChain: false, at: now };
  }

  /** Forgets the levels read, after the admin changed them: the next call waits for a new read. */
  forget() {
    this.reading = null;
    this.cached = null;
  }

  /** Where a player's stars are kept: under their home, so that every key of theirs sees them. */
  private key(address: string): string {
    return `campaign/${this.deps.home?.(address) ?? address}`;
  }

  private best(address: string): number[] {
    const key = this.key(address);
    return parseJson(this.deps.store.get(key) ?? "[]", arrayOf(isNumber), key);
  }

  async view(address: string): Promise<CampaignView> {
    const { chapters, levels, fromChain } = await this.levels();
    const best = this.best(address);
    return {
      chapters,
      levels,
      best: levels.map((_, i) => best[i] ?? 0),
      open: levels.map((_, i) => isOpen(best, i + 1)),
      fromChain,
      realm: this.deps.realm,
    };
  }

  /** The settings of a level, when the player has opened it. */
  async opened(address: string, levelNumber: number): Promise<LevelDef> {
    const { levels } = await this.levels();
    const def = levels[levelNumber - 1];
    if (!Number.isInteger(levelNumber) || !def) throw new CampaignError("no such level");
    if (!isOpen(this.best(address), levelNumber)) throw new CampaignError(`clear level ${levelNumber - 1} first`);
    return def;
  }

  /**
   * Counts a settled story level for its player: the best stars, and on the
   * first clear the nuggets and the title. Writes all of it on the level's
   * result, for the end screen.
   */
  countLevel(match: MatchState) {
    const level = match.level;
    const result = level?.result;
    const player = match.seats.find((seat) => !seat.bot);
    if (!level || !result || !player) return;
    const best = this.best(player.address);
    const before = best[level.n - 1] ?? 0;
    const first = result.cleared && before === 0;
    if (result.stars > before) {
      while (best.length < level.n) best.push(0);
      best[level.n - 1] = result.stars;
      this.deps.store.set(this.key(player.address), JSON.stringify(best));
    }
    // The levels as last read; after a restart, the server's own copy.
    const levels = this.cached?.levels ?? seedLevels;
    const def = levels[level.n - 1];
    const nuggets = first ? (def?.nuggets ?? 0) : 0;
    const title = first ? (def?.title ?? "") : "";
    if (nuggets > 0) this.deps.challenges.giveNuggets(player.address, nuggets);
    if (title) this.deps.challenges.giveLooks(player.address, [title]);
    Object.assign(result, {
      first,
      nuggets,
      title,
      best: Math.max(before, result.stars),
      next: result.cleared && level.n < levels.length ? level.n + 1 : 0,
    });
  }
}

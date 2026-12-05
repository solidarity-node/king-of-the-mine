// The story mode: levels played alone against a
// bot. The levels' settings live on chain, in the campaign realm; the server
// reads them, plays the levels with its referee and bots, and keeps each
// player's stars here, with the nuggets and titles of the first clears. A
// story level writes nothing on chain: no result, no XP, no Elo.

import { AttackKind, BotLevel, Building, Goal, OpenHeroes, OpenInstinct, OpenPickaxe, Race, type CampaignView, type KeyValueStorage, type LevelDef } from "@clickerwars/core";
import type { Challenges } from "./challenges.ts";
import type { MatchState } from "./game/match.ts";

const MG = 1000;
const bit = (n: number) => 1 << n;
const mines = bit(Building.Prospector) | bit(Building.MineShaft);
const allBuildings = mines | bit(Building.CrystalForge) | bit(Building.Strongbox);
const upgrades = OpenPickaxe | OpenInstinct;
const fight = bit(AttackKind.Rats) | bit(AttackKind.Raid) | bit(AttackKind.CaveIn);

/** The first campaign, as the server adds it to the realm when it is the admin (gnodev), and plays it when the chain does not answer. */
export const seedChapters = ["The Crystal", "Rats in the Walls", "Traps and Trolls"];

type Seed = Omit<LevelDef, "n">;
const level = (l: Partial<Seed> & Pick<Seed, "chapter" | "name" | "line" | "race" | "bot" | "seconds" | "goal" | "stars" | "nuggets">): Seed => ({
  stock: 100 * MG,
  open: 0,
  attacks: 0,
  botAttacks: 0,
  trolls: 0,
  target: 0,
  title: "",
  ...l,
});

export const seedLevels: LevelDef[] = [
  // Level 1 teaches the two ways to mine: tap the crystal, and let a Prospector dig (since 1 December; before, taps only).
  level({ chapter: 1, name: "First Swing", line: "The crystal hums. Tap it, then let a Prospector dig for you.", race: Race.Gnome, bot: BotLevel.Easy, seconds: 120, open: bit(Building.Prospector) | OpenPickaxe, goal: Goal.HandMined, target: 120 * MG, stars: [300 * MG, 1000 * MG, 1650 * MG], nuggets: 10 }),
  level({ chapter: 1, name: "Dig In", line: "One Prospector mines while you tap. Six mine a lot.", race: Race.Gnome, bot: BotLevel.Easy, seconds: 150, open: bit(Building.Prospector) | OpenPickaxe, goal: Goal.Prospectors, target: 6, stars: [300 * MG, 1200 * MG, 1850 * MG], nuggets: 10 }),
  level({ chapter: 1, name: "Ten Strong", line: "At ten, every Prospector mines twice as much, and you pick a path.", race: Race.Gnome, bot: BotLevel.Easy, seconds: 180, open: bit(Building.Prospector) | upgrades, goal: Goal.Prospectors, target: 10, stars: [600 * MG, 2350 * MG, 3900 * MG], nuggets: 15 }),
  level({ chapter: 1, name: "Pip the Tinkerer", line: "Pip wants your crystal too. Out-mine him.", race: Race.Gnome, bot: BotLevel.Easy, seconds: 150, open: bit(Building.Prospector) | upgrades, goal: Goal.Win, stars: [500 * MG, 1450 * MG, 2250 * MG], nuggets: 20, title: "crystal-keeper" }),

  level({ chapter: 2, name: "Squeak!", line: "Something gnaws in the walls.", race: Race.Goblin, bot: BotLevel.Easy, seconds: 180, open: mines | upgrades, botAttacks: bit(AttackKind.Rats), goal: Goal.Chase, target: 8, stars: [500 * MG, 1600 * MG, 2500 * MG], nuggets: 15 }),
  level({ chapter: 2, name: "Hired Help", line: "Heroes cost gems, then earn more. Hire one.", race: Race.Goblin, bot: BotLevel.Easy, seconds: 195, open: mines | upgrades | OpenHeroes, botAttacks: bit(AttackKind.Rats), goal: Goal.WinWithHero, stars: [500 * MG, 2250 * MG, 3600 * MG], nuggets: 15 }),
  level({ chapter: 2, name: "Night Thieves", line: "Thieves run for the bridge. Catch them first.", race: Race.Goblin, bot: BotLevel.Normal, seconds: 180, open: mines | upgrades | bit(Building.Strongbox), botAttacks: bit(AttackKind.Raid), goal: Goal.RaidLoss, target: 500 * MG, stars: [500 * MG, 1250 * MG, 2300 * MG], nuggets: 20 }),
  level({ chapter: 2, name: "Flint the Raider", line: "Flint steals from everyone. Not from you.", race: Race.Goblin, bot: BotLevel.Easy, seconds: 270, open: allBuildings | upgrades | OpenHeroes, attacks: fight, botAttacks: fight, goal: Goal.Win, stars: [650 * MG, 3950 * MG, 6250 * MG], nuggets: 25, title: "rat-catcher" }),

  level({ chapter: 3, name: "Sticky Floor", line: "Glue on the floor, jaws in the dark.", race: Race.Sprite, bot: BotLevel.Normal, seconds: 180, open: allBuildings | bit(Building.GuardPost) | upgrades | OpenHeroes, botAttacks: bit(AttackKind.Rats) | bit(AttackKind.Trap), goal: Goal.Chase, target: 40, stars: [500 * MG, 1250 * MG, 2050 * MG], nuggets: 20 }),
  level({ chapter: 3, name: "Troll Toll", line: "Two trolls on the bridge today.", race: Race.Sprite, bot: BotLevel.Normal, seconds: 240, open: allBuildings | bit(Building.GuardPost) | upgrades | OpenHeroes, attacks: fight, botAttacks: fight, trolls: 2, goal: Goal.Trolls, target: 2, stars: [700 * MG, 3200 * MG, 5300 * MG], nuggets: 20 }),
  level({ chapter: 3, name: "Your Turn to Trap", line: "Now you set them.", race: Race.Sprite, bot: BotLevel.Easy, seconds: 240, open: allBuildings | bit(Building.GuardPost) | upgrades, attacks: bit(AttackKind.Trap), botAttacks: bit(AttackKind.Trap), goal: Goal.Win, stars: [600 * MG, 3250 * MG, 5150 * MG], nuggets: 25 }),
  level({ chapter: 3, name: "The Deep King", line: "At the bottom of the mine, a Rock Golem guards the oldest crystal.", race: Race.Dwarf, bot: BotLevel.Hard, seconds: 240, open: allBuildings | bit(Building.GuardPost) | upgrades | OpenHeroes, attacks: fight | bit(AttackKind.Trap), botAttacks: fight | bit(AttackKind.Trap), goal: Goal.Win, stars: [800 * MG, 2500 * MG, 4850 * MG], nuggets: 40, title: "deep-delver" }),
].map((l, i) => ({ ...l, n: i + 1 }));

/** A level's settings as the arguments of AddLevel, after the level number for SetLevel. */
const levelArgs = (l: LevelDef) =>
  [l.chapter, l.name, l.line, l.race, l.bot, l.seconds, l.stock, l.open, l.attacks, l.botAttacks, l.trolls, l.goal, l.target, ...l.stars, l.nuggets, l.title].map(String);

/**
 * The realm calls that bring the chain's campaign to the seed one: the
 * chapters and levels missing, then the levels whose settings changed.
 */
export function campaignCalls(chain: { chapters: string[]; levels: LevelDef[] }): Array<{ func: string; args: string[] }> {
  const calls: Array<{ func: string; args: string[] }> = [];
  seedChapters.forEach((name, i) => {
    if (i >= chain.chapters.length) calls.push({ func: "AddChapter", args: [name] });
    else if (chain.chapters[i] !== name) calls.push({ func: "SetChapter", args: [String(i + 1), name] });
  });
  seedLevels.forEach((l, i) => {
    const have = chain.levels[i];
    if (!have) calls.push({ func: "AddLevel", args: levelArgs(l) });
    else if (levelArgs(have).join("|") !== levelArgs(l).join("|")) calls.push({ func: "SetLevel", args: [String(l.n), ...levelArgs(l)] });
  });
  return calls;
}

export class CampaignError extends Error {}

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

  constructor(private readonly deps: CampaignDeps) {}

  /** The levels: the chain's, read again after a minute; the server's own copy while the chain does not answer or has none yet. */
  async levels(): Promise<Levels> {
    const t = this.deps.clock();
    if (this.cached && t - this.cached.at < (this.deps.cacheFor ?? 60)) return this.cached;
    let fresh: Levels = { chapters: seedChapters, levels: seedLevels, fromChain: false, at: t };
    if (this.deps.readChain) {
      try {
        const raw = JSON.parse(await this.deps.readChain()) as { chapters: string[]; levels: LevelDef[] };
        if (raw.levels.length > 0) fresh = { chapters: raw.chapters, levels: raw.levels, fromChain: true, at: t };
      } catch (err) {
        console.warn(`campaign: ${err instanceof Error ? err.message : String(err)}; playing the server's copy`);
      }
    }
    this.cached = fresh;
    return fresh;
  }

  /** Forgets the levels read, after the admin changed them. */
  forget() {
    this.cached = null;
  }

  /** Where a player's stars are kept: under their home, so that every key of theirs sees them. */
  private key(address: string): string {
    return `campaign/${this.deps.home?.(address) ?? address}`;
  }

  private best(address: string): number[] {
    return JSON.parse(this.deps.store.get(this.key(address)) ?? "[]") as number[];
  }

  async view(address: string): Promise<CampaignView> {
    const { chapters, levels, fromChain } = await this.levels();
    const best = this.best(address);
    return { chapters, levels, best: levels.map((_, i) => best[i] ?? 0), fromChain, realm: this.deps.realm };
  }

  /** The settings of level n, when the player has opened it: level 1, or the one after a level cleared. */
  async opened(address: string, n: number): Promise<LevelDef> {
    const { levels } = await this.levels();
    const def = levels[n - 1];
    if (!Number.isInteger(n) || !def) throw new CampaignError("no such level");
    if (n > 1 && !((this.best(address)[n - 2] ?? 0) > 0)) throw new CampaignError(`clear level ${n - 1} first`);
    return def;
  }

  /**
   * Counts a settled story level for its player: the best stars, and on the
   * first clear the nuggets and the title. Writes all of it on the level's
   * result, for the end screen.
   */
  settle(m: MatchState) {
    const lv = m.level;
    const r = lv?.result;
    const s = m.seats.find((x) => !x.bot);
    if (!lv || !r || !s) return;
    const best = this.best(s.address);
    const before = best[lv.n - 1] ?? 0;
    const first = r.cleared && before === 0;
    if (r.stars > before) {
      while (best.length < lv.n) best.push(0);
      best[lv.n - 1] = r.stars;
      this.deps.store.set(this.key(s.address), JSON.stringify(best));
    }
    // The levels as last read; after a restart, the server's own copy.
    const levels = this.cached?.levels ?? seedLevels;
    const def = levels[lv.n - 1];
    const nuggets = first ? (def?.nuggets ?? 0) : 0;
    const title = first ? (def?.title ?? "") : "";
    if (nuggets > 0) this.deps.challenges.giveNuggets(s.address, nuggets);
    if (title) this.deps.challenges.giveLooks(s.address, [title]);
    const total = levels.length;
    Object.assign(r, { first, nuggets, title, best: Math.max(before, r.stars), next: r.cleared && lv.n < total ? lv.n + 1 : 0 });
  }
}

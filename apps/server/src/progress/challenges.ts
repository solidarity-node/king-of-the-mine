// Challenges, badges and nuggets, kept by the game
// server only: it already sees every move, so a challenge needs no
// transaction. Every day brings three challenges, the same for everyone,
// drawn from a pool by the date. Achievements are done once, some in tiers;
// each tier earned is a medal, shown on the miner's card. Nuggets, the
// currency players earn by playing, buy looks: frames and titles. They are
// never sold, and never worth GNOT.
//
// The only thing that reaches the chain is the experience of the daily
// challenges: the server writes it on the seat of the match that earned it
// (bonusXP), and RecordMatch adds it to the player's level.
//
// Everything is counted when a match is settled, from what the match counted
// for each player (Stat in game/match/log.ts). Bots have no challenges.

import {
  BotLevel,
  type Achievement,
  type Badge,
  type ChallengesView,
  type KeyValueStorage,
  type Look,
  type LookKind,
  type MatchChallenges,
  type PlayerLook,
} from "@kingofthemine/core";
import { DomainError } from "../errors.ts";
import { end, type MatchState, Stat, trollsKnockedOut, won } from "../game/match.ts";
import { dayOf, rewardMinPlay, secondsPerDay } from "../game/xp.ts";
import {
  achievementDefs,
  Count,
  type DailyDef,
  dailyPool,
  type Facts,
  gems,
  lookDefs,
  lookSources,
  NumCounts,
  type Reward,
  stat,
} from "./challengeDefs.ts";

/** The nuggets of the chest, once the three challenges of the day are done. */
export const chestNuggets = 50;
/** The nuggets of every 7th day in a row. */
export const streakPrize = 100;
/**
 * The least a nugget item or look costs: two full
 * days of challenges, at 145 nuggets at most a day (the best win, the two
 * best play challenges and the chest). Only the deal of the day goes under it.
 */
export const minNuggets = 300;
/** The most experience the challenges add to one seat; the realm refuses more. */
export const maxBonusXP = 1000;

/** A small seeded random generator (mulberry32): the same day draws the same challenges on every server. */
export function random(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The three challenges of a UTC day: two to play, then one to win, each from its own family. */
export function dailyOf(dayNumber: number): DailyDef[] {
  const r = random(dayNumber * 2654435761);
  const families = (group: DailyDef["group"]) => [
    ...new Set(dailyPool.filter((d) => d.group === group).map((d) => d.family)),
  ];
  const shuffled = (xs: string[]) =>
    xs
      .map((x) => ({ x, k: r() }))
      .sort((a, b) => a.k - b.k)
      .map((o) => o.x);
  const chosen = [...shuffled(families("play")).slice(0, 2), shuffled(families("win"))[0]!];
  return chosen.map((family) => {
    const inFamily = dailyPool.filter((d) => d.family === family);
    return inFamily[Math.floor(r() * inFamily.length)]!;
  });
}

// ── Achievements and looks ──

const tierNames = ["bronze", "silver", "gold"];
/** A look still in the game, or "": a look taken out of the game is no longer worn. */
const knownLook = (id: string) => (lookDefs.some((l) => l.id === id) ? id : "");
const lookName = (id: string) => lookDefs.find((l) => l.id === id)?.name ?? id;
function rewardText(r: Reward): string {
  if (r.look)
    return lookDefs.find((l) => l.id === r.look)?.kind === "title"
      ? `the title ${lookName(r.look)}`
      : `the ${lookName(r.look)}`;
  return `${r.nuggets ?? 0} nuggets`;
}
/** The achievement tier that gives a look, in words; "" when it is bought. */
function lookSource(id: string): string {
  if (lookSources[id]) return lookSources[id]!;
  for (const a of achievementDefs) {
    const i = a.rewards.findIndex((r) => r.look === id);
    if (i >= 0) return a.tiers.length > 1 ? `${a.name}, ${tierNames[medalTier(a, i + 1) - 1]}` : a.name;
  }
  return "";
}

// ── A player's state ──

interface PlayerState {
  nuggets: number;
  /** The UTC day of `daily`. */
  day: number;
  /** The progress of the day's challenges, in the order of dailyIds. */
  daily: number[];
  /** Which challenges `daily` counts: progress belongs to a challenge, so a change of the pool during the day cannot move it to another one. */
  dailyIds?: string[];
  chestOpened: boolean;
  streak: number;
  /** The last day with a challenge done. */
  streakDay: number;
  bestStreak: number;
  counts: number[];
  /** Tiers earned, by achievement, in the order of achievementDefs. */
  tiers: number[];
  /** When each achievement's last tier came, to show the newest first. */
  tierAt: number[];
  owned: string[];
  frame: string;
  title: string;
  /** What the last matches did, for the end of the match. */
  reports: MatchChallenges[];
}

const fresh = (): PlayerState => ({
  nuggets: 0,
  day: 0,
  daily: [0, 0, 0],
  chestOpened: false,
  streak: 0,
  streakDay: 0,
  bestStreak: 0,
  counts: new Array<number>(NumCounts).fill(0),
  tiers: achievementDefs.map(() => 0),
  tierAt: achievementDefs.map(() => 0),
  owned: [],
  frame: "",
  title: "",
  reports: [],
});

const maxReports = 10;

export class ChallengeError extends DomainError {}

export interface ChallengeDeps {
  store: KeyValueStorage;
  clock: () => number;
  /** A player's level, as the server last read it. */
  levelOf: (address: string) => number;
  /** The level of the bots of a match. */
  botLevelOf: (matchId: number) => BotLevel;
  /** The address under which a key's progress is kept: the same for every key of a player (homes.ts). The key itself when left out. */
  home?: (address: string) => string;
}

export class Challenges {
  constructor(private readonly deps: ChallengeDeps) {}

  private load(address: string): PlayerState {
    const raw = this.deps.store.get(`challenges/${this.deps.home?.(address) ?? address}`);
    const p = raw ? { ...fresh(), ...(JSON.parse(raw) as Partial<PlayerState>) } : fresh();
    // Achievements added since the player's last save.
    while (p.tiers.length < achievementDefs.length) p.tiers.push(0);
    while (p.tierAt.length < achievementDefs.length) p.tierAt.push(0);
    while (p.counts.length < NumCounts) p.counts.push(0);
    return p;
  }

  private save(address: string, p: PlayerState) {
    this.deps.store.set(`challenges/${this.deps.home?.(address) ?? address}`, JSON.stringify(p));
  }

  /**
   * Starts a new day's challenges when the day changed. When the pool changed
   * during the day (a new version of the server), a challenge that stayed
   * keeps its progress and the others start at 0; the chest stays as it was.
   */
  private roll(p: PlayerState, today: number) {
    const defs = dailyOf(today);
    const ids = defs.map((d) => d.id);
    const same = p.dailyIds?.length === ids.length && ids.every((id, k) => p.dailyIds![k] === id);
    if (p.day === today && same) return;
    p.daily =
      p.day === today ? defs.map((d) => Math.min(d.of, p.daily[p.dailyIds?.indexOf(d.id) ?? -1] ?? 0)) : [0, 0, 0];
    if (p.day !== today) p.chestOpened = false;
    p.day = today;
    p.dailyIds = ids;
  }

  /** The streak as it stands today: broken when no challenge was done yesterday or today. */
  private streakNow(p: PlayerState, today: number): number {
    return p.streakDay >= today - 1 ? p.streak : 0;
  }

  /**
   * Counts a settled match for each of its players: today's challenges, the
   * achievements, the nuggets, and the experience of the challenges, which it
   * writes on the seat (bonusXP) for the result on chain.
   */
  settle(m: MatchState) {
    // Under two minutes of play, a match counts for nothing: no challenge, no medal, no nugget (rewardMinPlay).
    if (end(m) - m.startAt < rewardMinPlay) return;
    const today = dayOf(end(m));
    for (const [seat, s] of m.seats.entries()) {
      if (s.bot) continue;
      const win = won(m, s);
      const others = m.seats.filter((o) => o.team !== s.team);
      const facts: Facts = {
        won: win,
        finished: !s.surrendered,
        race: s.race,
        format: m.format,
        length: m.length,
        beatHardBot: win && others.some((o) => o.bot) && this.deps.botLevelOf(m.id) === BotLevel.Hard,
        buildings: s.buildings,
        tally: s.tally ?? [],
        trolls: trollsKnockedOut(m, seat),
      };
      s.bonusXP = this.count(s.address, m.id, today, facts);
    }
  }

  /** Counts a match's facts for a player; returns the experience its challenges earned. */
  count(address: string, matchId: number, today: number, f: Facts): number {
    const p = this.load(address);
    this.roll(p, today);
    const report: MatchChallenges = { matchId, daily: [], xp: 0, nuggets: 0, badges: [] };

    // Today's challenges.
    let doneOne = false;
    dailyOf(today).forEach((d, k) => {
      const from = p.daily[k] ?? 0;
      if (from >= d.of) return;
      const to = Math.min(d.of, from + Math.max(0, d.amount(f)));
      if (to === from) return;
      p.daily[k] = to;
      report.daily.push({ title: d.title, art: d.art, from, to, of: d.of });
      if (to >= d.of) {
        report.xp += d.xp;
        report.nuggets += d.nuggets;
        doneOne = true;
      }
    });
    if (doneOne && p.streakDay !== today) {
      p.streak = p.streakDay === today - 1 ? p.streak + 1 : 1;
      p.streakDay = today;
      p.bestStreak = Math.max(p.bestStreak, p.streak);
      if (p.streak % 7 === 0) report.nuggets += streakPrize;
    }

    // What the player has done in all.
    const n = p.counts;
    if (f.finished) n[Count.Matches]! += 1;
    n[Count.Trolls]! += f.trolls;
    n[Count.Stolen]! += gems(f, Stat.Stolen);
    n[Count.Intercepts]! += stat(f, Stat.Intercepts);
    n[Count.Stopped]! += stat(f, Stat.Chased);
    if (f.won) {
      n[Count.Wins]! += 1;
      n[Count.RacesWon]! |= 1 << f.race;
      n[Count.WinsInARow]! += 1;
      n[Count.BestWinsInARow] = Math.max(n[Count.BestWinsInARow]!, n[Count.WinsInARow]!);
      if (f.beatHardBot) n[Count.HardBotWins]! += 1;
      if (stat(f, Stat.Lost) === 0) n[Count.Untouched]! += 1;
    } else {
      n[Count.WinsInARow] = 0;
    }

    p.nuggets += report.nuggets;
    const gained = this.award(p, this.deps.levelOf(address));
    report.badges = gained.map(({ nuggets: _, ...b }) => b);
    report.nuggets += gained.reduce((sum, b) => sum + (b.nuggets ?? 0), 0);
    p.reports = [report, ...p.reports.filter((r) => r.matchId !== matchId)].slice(0, maxReports);
    this.save(address, p);
    return Math.min(maxBonusXP, report.xp);
  }

  /** Gives the tiers a player reached; returns them, with what each gave. */
  private award(p: PlayerState, level: number) {
    const out: Array<MatchChallenges["badges"][number] & { nuggets?: number }> = [];
    achievementDefs.forEach((a, k) => {
      const n = a.progress(p, level);
      while ((p.tiers[k] ?? 0) < a.tiers.length && n >= a.tiers[p.tiers[k]!]!) {
        const r = a.rewards[p.tiers[k]!] ?? {};
        p.tiers[k] = p.tiers[k]! + 1;
        p.tierAt[k] = this.deps.clock();
        if (r.nuggets) p.nuggets += r.nuggets;
        if (r.look && !p.owned.includes(r.look)) p.owned.push(r.look);
        out.push({
          name: a.name,
          art: a.art,
          tier: medalTier(a, p.tiers[k]!),
          reward: rewardText(r),
          nuggets: r.nuggets,
        });
      }
    });
    return out;
  }

  /** What the challenges screen shows. */
  view(address: string): ChallengesView {
    const p = this.load(address);
    const now = this.deps.clock();
    const today = dayOf(now);
    this.roll(p, today);
    // A level reached since the last match counts now.
    const gained = this.award(p, this.deps.levelOf(address));
    if (gained.length > 0) this.save(address, p);
    const daily = dailyOf(today).map((d, k) => ({
      id: d.id,
      title: d.title,
      art: d.art,
      n: p.daily[k] ?? 0,
      of: d.of,
      xp: d.xp,
      nuggets: d.nuggets,
    }));
    const level = this.deps.levelOf(address);
    const achievements: Achievement[] = achievementDefs.map((a, k) => ({
      id: a.id,
      name: a.name,
      what: a.what,
      art: a.art,
      n: a.progress(p, level),
      tiers: a.tiers,
      got: p.tiers[k] ?? 0,
      medals: a.tiers.map((_, i) => medalTier(a, i + 1)),
      rewards: a.rewards.map(rewardText),
    }));
    const looks: Look[] = lookDefs.map((l) => ({
      id: l.id,
      kind: l.kind,
      name: l.name,
      price: l.price,
      from: l.price > 0 ? "" : lookSource(l.id),
      owned: p.owned.includes(l.id),
    }));
    return {
      day: today,
      resetsAt: (today + 1) * secondsPerDay,
      daily,
      chest: { nuggets: chestNuggets, ready: daily.every((d) => d.n >= d.of), opened: p.chestOpened },
      streak: { days: this.streakNow(p, today), today: p.streakDay === today, prize: streakPrize },
      achievements,
      nuggets: p.nuggets,
      looks,
      wearing: { frame: knownLook(p.frame), title: knownLook(p.title) },
    };
  }

  /** Opens the chest of the day, once the three challenges are done. */
  openChest(address: string): ChallengesView {
    const p = this.load(address);
    const today = dayOf(this.deps.clock());
    this.roll(p, today);
    if (p.chestOpened) throw new ChallengeError("today's chest is already open");
    if (dailyOf(today).some((d, k) => (p.daily[k] ?? 0) < d.of))
      throw new ChallengeError("finish today's three challenges to open the chest");
    p.chestOpened = true;
    p.nuggets += chestNuggets;
    this.save(address, p);
    return this.view(address);
  }

  /** Buys a look with nuggets. */
  buy(address: string, id: string): ChallengesView {
    const l = lookDefs.find((x) => x.id === id);
    if (!l) throw new ChallengeError("unknown look");
    const p = this.load(address);
    if (p.owned.includes(id)) throw new ChallengeError("you have it already");
    if (l.price === 0) throw new ChallengeError(`earn it: ${lookSource(id)}`);
    if (p.nuggets < l.price) throw new ChallengeError(`it costs ${l.price} nuggets; you have ${p.nuggets}`);
    p.nuggets -= l.price;
    p.owned.push(id);
    this.save(address, p);
    return this.view(address);
  }

  /** Takes nuggets for something of the shop; throws when the player has too few. Returns what is left. */
  spendNuggets(address: string, nuggets: number): number {
    const p = this.load(address);
    if (p.nuggets < nuggets) throw new ChallengeError(`it costs ${nuggets} nuggets; you have ${p.nuggets}`);
    p.nuggets -= nuggets;
    this.save(address, p);
    return p.nuggets;
  }

  /** Gives nuggets: the first clear of a story level. */
  giveNuggets(address: string, nuggets: number) {
    if (!(nuggets > 0)) return;
    const p = this.load(address);
    p.nuggets += Math.floor(nuggets);
    this.save(address, p);
  }

  /** Gives looks that come with a pack of the shop, such as the Founder frame and title. */
  giveLooks(address: string, ids: string[]) {
    const p = this.load(address);
    const missing = ids.filter((id) => !p.owned.includes(id));
    if (missing.length === 0) return;
    p.owned.push(...missing);
    this.save(address, p);
  }

  /** Wears a look the player owns; an empty id takes off the frame or the title of `kind`. */
  wear(address: string, id: string, kind: LookKind): ChallengesView {
    const p = this.load(address);
    if (id !== "") {
      const l = lookDefs.find((x) => x.id === id);
      if (!l || l.kind !== kind) throw new ChallengeError("unknown look");
      if (!p.owned.includes(id)) throw new ChallengeError("you do not have this look yet");
    }
    if (kind === "frame") p.frame = id;
    else p.title = id;
    this.save(address, p);
    return this.view(address);
  }

  /** What a match did for a player's challenges; null until it is settled. */
  report(address: string, matchId: number): MatchChallenges | null {
    return this.load(address).reports.find((r) => r.matchId === matchId) ?? null;
  }

  /** What a player wears: their frame, their title, and their three best medals. */
  look(address: string): PlayerLook {
    const p = this.load(address);
    const badges: Array<Badge & { at: number }> = [];
    achievementDefs.forEach((a, k) => {
      const got = p.tiers[k] ?? 0;
      if (got > 0) badges.push({ art: a.art, name: a.name, tier: medalTier(a, got), at: p.tierAt[k] ?? 0 });
    });
    badges.sort((x, y) => y.tier - x.tier || y.at - x.at);
    return {
      frame: knownLook(p.frame),
      title: knownLook(p.title) ? lookName(p.title) : "",
      badges: badges.slice(0, 3).map(({ at: _, ...b }) => b),
      medals: p.tiers.reduce((a, b) => a + b, 0),
      allMedals: achievementDefs.reduce((a, d) => a + d.tiers.length, 0),
    };
  }

  // ── Which address plays as which player on chain, for the cards of other players ──

  learn(chainPlayerId: number, address: string) {
    if (this.deps.store.get(`chain-player/${chainPlayerId}`) !== address)
      this.deps.store.set(`chain-player/${chainPlayerId}`, address);
  }

  addressOf(chainPlayerId: number): string | null {
    return this.deps.store.get(`chain-player/${chainPlayerId}`);
  }
}

/** The colour of a medal: an achievement of one tier is gold; of three, bronze, silver, gold. */
export function medalTier(a: { tiers: number[] }, got: number): number {
  if (got <= 0) return 0;
  return 3 - a.tiers.length + got;
}

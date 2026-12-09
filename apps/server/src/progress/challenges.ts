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
  type StreakView,
} from "@kingofthemine/core";
import { DomainError } from "../errors.ts";
import { arrayOf, isBoolean, isNumber, isString, objectOf, optional, parseJson } from "../shape.ts";
import { endOf, hasWon, type MatchState, Stat, trollsKnockedOut } from "../game/match.ts";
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
export const chestNuggets = 35;
/** The days of a streak's cycle: the last day of each brings streakPrize. */
export const StreakCycle = 7;
/** The nuggets of the last day of each cycle of the streak. */
export const streakPrize = 65;

/**
 * The streak as the app shows it: the candles of the current cycle,
 * those lit (today's once it counts), and today's, the next one while today
 * does not count yet.
 */
export function streakView(days: number, doneToday: boolean): StreakView {
  let lit = days % StreakCycle;
  if (days > 0 && doneToday) lit = ((days - 1) % StreakCycle) + 1;
  return {
    days,
    today: doneToday,
    prize: streakPrize,
    cycle: StreakCycle,
    lit,
    candle: doneToday ? lit - 1 : lit,
  };
}
/**
 * The least a nugget item or look costs: more than three full days of
 * challenges, at 95 nuggets at most a day (the best win, the two best play
 * challenges and the chest). Only the deal of the day goes under it.
 */
export const minNuggets = 300;
/** The most experience the challenges add to one seat; the realm refuses more. */
export const maxBonusXP = 1000;

/** A small seeded random generator (mulberry32): the same day draws the same challenges on every server. */
export function random(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** The three challenges of a UTC day: two to play, then one to win, each from its own family. */
export function dailyOf(dayNumber: number): DailyDef[] {
  const draw = random(dayNumber * 2654435761);
  const families = (group: DailyDef["group"]) => [
    ...new Set(dailyPool.filter((challenge) => challenge.group === group).map((challenge) => challenge.family)),
  ];
  const shuffled = (names: string[]) =>
    names
      .map((name) => ({ name, key: draw() }))
      .sort((left, right) => left.key - right.key)
      .map((entry) => entry.name);
  const chosen = [...shuffled(families("play")).slice(0, 2), shuffled(families("win"))[0]!];
  return chosen.map((family) => {
    const inFamily = dailyPool.filter((challenge) => challenge.family === family);
    return inFamily[Math.floor(draw() * inFamily.length)]!;
  });
}

// ── Achievements and looks ──

const tierNames = ["bronze", "silver", "gold"];
/** A look still in the game, or "": a look taken out of the game is no longer worn. */
const knownLook = (id: string) => (lookDefs.some((look) => look.id === id) ? id : "");
const lookName = (id: string) => lookDefs.find((look) => look.id === id)?.name ?? id;
function rewardText(reward: Reward): string {
  if (reward.look) {
    return lookDefs.find((look) => look.id === reward.look)?.kind === "title"
      ? `the title ${lookName(reward.look)}`
      : `the ${lookName(reward.look)}`;
  }
  return `${reward.nuggets ?? 0} nuggets`;
}
/** The achievement tier that gives a look, in words; "" when it is bought. */
function lookSource(id: string): string {
  if (lookSources[id]) return lookSources[id]!;
  for (const achievement of achievementDefs) {
    const i = achievement.rewards.findIndex((reward) => reward.look === id);
    if (i >= 0)
      return achievement.tiers.length > 1
        ? `${achievement.name}, ${tierNames[medalTier(achievement, i + 1) - 1]}`
        : achievement.name;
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

/** What a match did to a player's challenges, as stored. */
const isMatchChallenges = objectOf({
  matchId: isNumber,
  daily: arrayOf(objectOf({ title: isString, art: isString, from: isNumber, to: isNumber, of: isNumber })),
  xp: isNumber,
  nuggets: isNumber,
  badges: arrayOf(objectOf({ name: isString, art: isString, tier: isNumber, reward: isString })),
});

/** A player's challenges as stored; a field missing in an older save takes its fresh value. */
const isStoredPlayer = objectOf({
  nuggets: optional(isNumber),
  day: optional(isNumber),
  daily: optional(arrayOf(isNumber)),
  dailyIds: optional(arrayOf(isString)),
  chestOpened: optional(isBoolean),
  streak: optional(isNumber),
  streakDay: optional(isNumber),
  bestStreak: optional(isNumber),
  counts: optional(arrayOf(isNumber)),
  tiers: optional(arrayOf(isNumber)),
  tierAt: optional(arrayOf(isNumber)),
  owned: optional(arrayOf(isString)),
  frame: optional(isString),
  title: optional(isString),
  reports: optional(arrayOf(isMatchChallenges)),
});

/** The fields of a stored player that are there. */
const present = <T extends object>(stored: T): Partial<T> =>
  Object.fromEntries(Object.entries(stored).filter(([, value]) => value !== undefined)) as Partial<T>;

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
    const key = `challenges/${this.deps.home?.(address) ?? address}`;
    const raw = this.deps.store.get(key);
    const player: PlayerState = raw ? { ...fresh(), ...present(parseJson(raw, isStoredPlayer, key)) } : fresh();
    // Achievements added since the player's last save.
    while (player.tiers.length < achievementDefs.length) player.tiers.push(0);
    while (player.tierAt.length < achievementDefs.length) player.tierAt.push(0);
    while (player.counts.length < NumCounts) player.counts.push(0);
    return player;
  }

  private save(address: string, player: PlayerState) {
    this.deps.store.set(`challenges/${this.deps.home?.(address) ?? address}`, JSON.stringify(player));
  }

  /**
   * Starts a new day's challenges when the day changed. When the pool changed
   * during the day (a new version of the server), a challenge that stayed
   * keeps its progress and the others start at 0; the chest stays as it was.
   */
  private roll(player: PlayerState, today: number) {
    const defs = dailyOf(today);
    const ids = defs.map((challenge) => challenge.id);
    const same = player.dailyIds?.length === ids.length && ids.every((id, index) => player.dailyIds![index] === id);
    if (player.day === today && same) return;
    player.daily =
      player.day === today
        ? defs.map((challenge) =>
            Math.min(challenge.of, player.daily[player.dailyIds?.indexOf(challenge.id) ?? -1] ?? 0),
          )
        : [0, 0, 0];
    if (player.day !== today) player.chestOpened = false;
    player.day = today;
    player.dailyIds = ids;
  }

  /** The streak as it stands today: broken when no challenge was done yesterday or today. */
  private streakNow(player: PlayerState, today: number): number {
    return player.streakDay >= today - 1 ? player.streak : 0;
  }

  /**
   * Counts a settled match for each of its players: today's challenges, the
   * achievements, the nuggets, and the experience of the challenges, which it
   * writes on the seat (bonusXP) for the result on chain.
   */
  countMatch(match: MatchState) {
    // Under two minutes of play, a match counts for nothing: no challenge, no medal, no nugget (rewardMinPlay).
    if (endOf(match) - match.startAt < rewardMinPlay) return;
    const today = dayOf(endOf(match));
    for (const [seatIndex, seat] of match.seats.entries()) {
      if (seat.bot) continue;
      const win = hasWon(match, seat);
      const others = match.seats.filter((other) => other.team !== seat.team);
      const facts: Facts = {
        won: win,
        finished: !seat.surrendered,
        race: seat.race,
        format: match.format,
        length: match.length,
        beatHardBot: win && others.some((other) => other.bot) && this.deps.botLevelOf(match.id) === BotLevel.Hard,
        buildings: seat.buildings,
        tally: seat.tally,
        trolls: trollsKnockedOut(match, seatIndex),
      };
      seat.bonusXP = this.count(seat.address, match.id, today, facts);
    }
  }

  /** Counts a match's facts for a player; returns the experience its challenges earned. */
  count(address: string, matchId: number, today: number, facts: Facts): number {
    const player = this.load(address);
    this.roll(player, today);
    const report: MatchChallenges = { matchId, daily: [], xp: 0, nuggets: 0, badges: [] };

    // Today's challenges.
    let doneOne = false;
    dailyOf(today).forEach((challenge, index) => {
      const from = player.daily[index] ?? 0;
      if (from >= challenge.of) return;
      const to = Math.min(challenge.of, from + Math.max(0, challenge.amount(facts)));
      if (to === from) return;
      player.daily[index] = to;
      report.daily.push({ title: challenge.title, art: challenge.art, from, to, of: challenge.of });
      if (to >= challenge.of) {
        report.xp += challenge.xp;
        report.nuggets += challenge.nuggets;
        doneOne = true;
      }
    });
    if (doneOne && player.streakDay !== today) {
      player.streak = player.streakDay === today - 1 ? player.streak + 1 : 1;
      player.streakDay = today;
      player.bestStreak = Math.max(player.bestStreak, player.streak);
      if (player.streak % StreakCycle === 0) report.nuggets += streakPrize;
    }

    // What the player has done in all.
    const counts = player.counts;
    if (facts.finished) counts[Count.Matches]! += 1;
    counts[Count.Trolls]! += facts.trolls;
    counts[Count.Stolen]! += gems(facts, Stat.Stolen);
    counts[Count.Intercepts]! += stat(facts, Stat.Intercepts);
    counts[Count.Stopped]! += stat(facts, Stat.Chased);
    if (facts.won) {
      counts[Count.Wins]! += 1;
      counts[Count.RacesWon]! |= 1 << facts.race;
      counts[Count.WinsInARow]! += 1;
      counts[Count.BestWinsInARow] = Math.max(counts[Count.BestWinsInARow]!, counts[Count.WinsInARow]!);
      if (facts.beatHardBot) counts[Count.HardBotWins]! += 1;
      if (stat(facts, Stat.Lost) === 0) counts[Count.Untouched]! += 1;
    } else {
      counts[Count.WinsInARow] = 0;
    }

    player.nuggets += report.nuggets;
    const gained = this.award(player, this.deps.levelOf(address));
    report.badges = gained.map(({ nuggets: _, ...badge }) => badge);
    report.nuggets += gained.reduce((sum, badge) => sum + (badge.nuggets ?? 0), 0);
    player.reports = [report, ...player.reports.filter((entry) => entry.matchId !== matchId)].slice(0, maxReports);
    this.save(address, player);
    return Math.min(maxBonusXP, report.xp);
  }

  /** Gives the tiers a player reached; returns them, with what each gave. */
  private award(player: PlayerState, level: number) {
    const out: Array<MatchChallenges["badges"][number] & { nuggets?: number }> = [];
    achievementDefs.forEach((achievement, index) => {
      const reached = achievement.progress(player, level);
      while (
        (player.tiers[index] ?? 0) < achievement.tiers.length &&
        reached >= achievement.tiers[player.tiers[index]!]!
      ) {
        const reward = achievement.rewards[player.tiers[index]!] ?? {};
        player.tiers[index] = player.tiers[index]! + 1;
        player.tierAt[index] = this.deps.clock();
        if (reward.nuggets) player.nuggets += reward.nuggets;
        if (reward.look && !player.owned.includes(reward.look)) player.owned.push(reward.look);
        out.push({
          name: achievement.name,
          art: achievement.art,
          tier: medalTier(achievement, player.tiers[index]!),
          reward: rewardText(reward),
          nuggets: reward.nuggets,
        });
      }
    });
    return out;
  }

  /** What the challenges screen shows. */
  view(address: string): ChallengesView {
    const player = this.load(address);
    const now = this.deps.clock();
    const today = dayOf(now);
    this.roll(player, today);
    // A level reached since the last match counts now.
    const gained = this.award(player, this.deps.levelOf(address));
    if (gained.length > 0) this.save(address, player);
    const daily = dailyOf(today).map((challenge, index) => ({
      id: challenge.id,
      title: challenge.title,
      art: challenge.art,
      n: player.daily[index] ?? 0,
      of: challenge.of,
      xp: challenge.xp,
      nuggets: challenge.nuggets,
    }));
    const level = this.deps.levelOf(address);
    const achievements: Achievement[] = achievementDefs.map((achievement, index) => ({
      id: achievement.id,
      name: achievement.name,
      what: achievement.what,
      art: achievement.art,
      n: achievement.progress(player, level),
      tiers: achievement.tiers,
      got: player.tiers[index] ?? 0,
      medals: achievement.tiers.map((_, i) => medalTier(achievement, i + 1)),
      rewards: achievement.rewards.map(rewardText),
    }));
    const looks: Look[] = lookDefs.map((look) => ({
      id: look.id,
      kind: look.kind,
      name: look.name,
      price: look.price,
      from: look.price > 0 ? "" : lookSource(look.id),
      owned: player.owned.includes(look.id),
    }));
    return {
      day: today,
      resetsAt: (today + 1) * secondsPerDay,
      daily,
      chest: {
        nuggets: chestNuggets,
        ready: daily.every((challenge) => challenge.n >= challenge.of),
        opened: player.chestOpened,
      },
      streak: streakView(this.streakNow(player, today), player.streakDay === today),
      achievements,
      nuggets: player.nuggets,
      looks,
      wearing: { frame: knownLook(player.frame), title: knownLook(player.title) },
    };
  }

  /** Opens the chest of the day, once the three challenges are done. */
  openChest(address: string): ChallengesView {
    const player = this.load(address);
    const today = dayOf(this.deps.clock());
    this.roll(player, today);
    if (player.chestOpened) throw new ChallengeError("today's chest is already open");
    if (dailyOf(today).some((challenge, index) => (player.daily[index] ?? 0) < challenge.of)) {
      throw new ChallengeError("finish today's three challenges to open the chest");
    }
    player.chestOpened = true;
    player.nuggets += chestNuggets;
    this.save(address, player);
    return this.view(address);
  }

  /** Buys a look with nuggets. */
  buy(address: string, id: string): ChallengesView {
    const look = lookDefs.find((known) => known.id === id);
    if (!look) throw new ChallengeError("unknown look");
    const player = this.load(address);
    if (player.owned.includes(id)) throw new ChallengeError("you have it already");
    if (look.price === 0) throw new ChallengeError(`earn it: ${lookSource(id)}`);
    if (player.nuggets < look.price)
      throw new ChallengeError(`it costs ${look.price} nuggets; you have ${player.nuggets}`);
    player.nuggets -= look.price;
    player.owned.push(id);
    this.save(address, player);
    return this.view(address);
  }

  /** Takes nuggets for something of the shop; throws when the player has too few. Returns what is left. */
  spendNuggets(address: string, nuggets: number): number {
    const player = this.load(address);
    if (player.nuggets < nuggets) throw new ChallengeError(`it costs ${nuggets} nuggets; you have ${player.nuggets}`);
    player.nuggets -= nuggets;
    this.save(address, player);
    return player.nuggets;
  }

  /** Gives nuggets: the first clear of a story level. */
  giveNuggets(address: string, nuggets: number) {
    if (!(nuggets > 0)) return;
    const player = this.load(address);
    player.nuggets += Math.floor(nuggets);
    this.save(address, player);
  }

  /** Gives looks that come with a pack of the shop, such as the Founder frame and title. */
  giveLooks(address: string, ids: string[]) {
    const player = this.load(address);
    const missing = ids.filter((id) => !player.owned.includes(id));
    if (missing.length === 0) return;
    player.owned.push(...missing);
    this.save(address, player);
  }

  /** Wears a look the player owns; an empty id takes off the frame or the title of `kind`. */
  wear(address: string, id: string, kind: LookKind): ChallengesView {
    const player = this.load(address);
    if (id !== "") {
      const look = lookDefs.find((known) => known.id === id);
      if (!look || look.kind !== kind) throw new ChallengeError("unknown look");
      if (!player.owned.includes(id)) throw new ChallengeError("you do not have this look yet");
    }
    if (kind === "frame") player.frame = id;
    else player.title = id;
    this.save(address, player);
    return this.view(address);
  }

  /** What a match did for a player's challenges; null until it is settled. */
  report(address: string, matchId: number): MatchChallenges | null {
    return this.load(address).reports.find((report) => report.matchId === matchId) ?? null;
  }

  /** What a player wears: their frame, their title, and their three best medals. */
  look(address: string): PlayerLook {
    const player = this.load(address);
    const badges: Array<Badge & { at: number }> = [];
    achievementDefs.forEach((achievement, index) => {
      const got = player.tiers[index] ?? 0;
      if (got > 0)
        badges.push({
          art: achievement.art,
          name: achievement.name,
          tier: medalTier(achievement, got),
          at: player.tierAt[index] ?? 0,
        });
    });
    badges.sort((left, right) => right.tier - left.tier || right.at - left.at);
    return {
      frame: knownLook(player.frame),
      title: knownLook(player.title) ? lookName(player.title) : "",
      badges: badges.slice(0, 3).map(({ at: _, ...badge }) => badge),
      medals: player.tiers.reduce((sum, tier) => sum + tier, 0),
      allMedals: achievementDefs.reduce((sum, achievement) => sum + achievement.tiers.length, 0),
    };
  }

  // ── Which address plays as which player on chain, for the cards of other players ──

  learn(chainPlayerId: number, address: string) {
    if (this.deps.store.get(`chain-player/${chainPlayerId}`) !== address) {
      this.deps.store.set(`chain-player/${chainPlayerId}`, address);
    }
  }

  addressOf(chainPlayerId: number): string | null {
    return this.deps.store.get(`chain-player/${chainPlayerId}`);
  }
}

/** The colour of a medal: an achievement of one tier is gold; of three, bronze, silver, gold. */
export function medalTier(achievement: { tiers: number[] }, got: number): number {
  if (got <= 0) return 0;
  return 3 - achievement.tiers.length + got;
}

// Experience and levels: the rules. The game server
// counts the experience of every match it settles of two minutes of play at
// least (rewardMinPlay): 10 XP per minute of play,
// half as much again for a win, and 100 more for the first win of the day
// (UTC) in a match of two minutes at least, plus what the player's challenges
// earned. A level costs 50 XP more than the one before up to level
// 10, then 500 XP each, with no last level. The realm game/v1 adds up
// the experience of the players on chain, and draws the same curve
// (progress, levels.gno): change both together.

import type { Profile } from "@kingofthemine/core";

export const xpPerMinute = 10;
export const dailyWinXP = 100;
/** Seconds of play for the daily win bonus. */
export const dailyWinMinPlay = 120;
/**
 * Seconds of play a match needs to give anything: experience, the progress
 * of the challenges, medals and nuggets. A match given up
 * sooner, by surrender or in the countdown, gives nothing; its rating still
 * changes when it is ranked.
 */
export const rewardMinPlay = 120;
/** The XP a level costs more than the one before… */
export const xpStep = 50;
/** …up to this level; then every level costs xpStep × xpStepLevels. */
export const xpStepLevels = 10;
/** A UTC day, in seconds: the daily win bonus, the daily challenges and the Trader's stall change with it. */
export const secondsPerDay = 86_400;

/** The day of a time in seconds, as the daily win bonus counts it. */
export const dayOf = (at: number) => Math.floor(at / secondsPerDay);

/**
 * The experience of a match for one player: played is the seconds of play,
 * won whether their team won, firstWinToday whether it is their first win of
 * the day, and bonus what their challenges earned.
 */
export function matchXP(played: number, won: boolean, firstWinToday: boolean, bonus: number): number {
  const seconds = Math.max(0, played);
  let xp = Math.trunc((seconds * xpPerMinute) / 60);
  if (won) {
    xp += Math.trunc(xp / 2);
    if (firstWinToday && seconds >= dailyWinMinPlay) xp += dailyWinXP;
  }
  return xp + Math.max(0, bonus);
}

/** The level reached with xp experience, the experience gained within it, and what the next level costs. */
export function progress(xp: number): { level: number; levelXp: number; nextLevelXp: number } {
  let level = 1;
  let rest = Math.max(0, xp);
  while (level < xpStepLevels) {
    const need = xpStep * level;
    if (rest < need) return { level, levelXp: rest, nextLevelXp: need };
    rest -= need;
    level++;
  }
  const need = xpStep * xpStepLevels;
  return { level: level + Math.trunc(rest / need), levelXp: rest % need, nextLevelXp: need };
}

/** The titles and frames levels earn, from the lowest level. */
export const titleLevels: ReadonlyArray<{ level: number; title: string; frame: string }> = [
  { level: 10, title: "Tunneler", frame: "bronze" },
  { level: 25, title: "Gem Hunter", frame: "silver" },
  { level: 50, title: "Gem Baron", frame: "gold" },
  { level: 100, title: "Mountain King", frame: "crystal" },
];

/** The highest title a level reached, or none. */
const reachedAt = (level: number) => titleLevels.filter((title) => level >= title.level).at(-1);

/** The title a level earns: none before the first. */
export function titleOf(level: number): string {
  return reachedAt(level)?.title ?? "";
}

/** The frame around the level: none before the first title. */
export function frameOf(level: number): string {
  return reachedAt(level)?.frame ?? "";
}

/** A player's profile with xp experience. */
export function profileOf(xp: number): Profile {
  const reached = progress(xp);
  return { xp: Math.max(0, xp), ...reached, title: titleOf(reached.level), frame: frameOf(reached.level) };
}

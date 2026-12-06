// The words and numbers of the notice board: the
// time to the new notices, the streak's candles, and the medals on the
// shelves. The game server counts everything; these only show it.
import type { Achievement, ChallengesView } from "@kingofthemine/core";

type Streak = ChallengesView["streak"];

/** A wait in hours and minutes, the minutes rounded up: "7 h 12 min", "12 min". */
export function hoursAndMinutes(seconds: number): string {
  const whole = Math.max(0, Math.round(seconds));
  const hours = Math.floor(whole / 3600);
  const minutes = Math.ceil((whole % 3600) / 60);
  return hours > 0 ? `${hours} h ${minutes} min` : `${minutes} min`;
}

/** The candles of a cycle of the streak, from 0; the server says how many (StreakView.cycle) and which are lit. */
export const candlesOf = (streak: Streak): number[] => Array.from({ length: Math.max(0, streak.cycle) }, (_, i) => i);

/** The word under a candle: "Today" (StreakView.candle), "Prize" for the last of the cycle, or its day. */
export function candleLabel(candle: number, streak: Streak): string {
  if (candle === streak.candle) return "Today";
  if (candle === streak.cycle - 1) return "Prize";
  return `Day ${candle + 1}`;
}

/**
 * What the last day of a cycle brings: "Day 7: +50 nuggets", and the first
 * time, the first reward of the Loyal Miner when its first tier is a cycle.
 */
export function streakPrizeText(streak: Streak, achievements: Achievement[]): string {
  const loyal = achievements.find((achievement) => achievement.id === "loyal-miner");
  const first = loyal && loyal.got === 0 && loyal.tiers[0] === streak.cycle ? loyal.rewards[0] : undefined;
  return `Day ${streak.cycle}: +${streak.prize} nuggets${first ? ` and ${first}` : ""}`;
}

/** The title of the streak: "3 days in a row", or an invitation to start one. */
export function streakTitle(days: number): string {
  if (days === 0) return "Start a streak today";
  return `${days} day${days > 1 ? "s" : ""} in a row`;
}

/** The medal an achievement shows: the tier of its last level earned, or 0 before the first. */
export const medalTier = (achievement: Achievement): number =>
  achievement.got > 0 ? (achievement.medals[achievement.got - 1] ?? 0) : 0;

/** The threshold of the next level, or of the last one once all are earned. */
export const nextThreshold = (achievement: Achievement): number =>
  achievement.tiers[achievement.got] ?? achievement.tiers[achievement.tiers.length - 1] ?? 0;

/** The achievement shown first: the first one started but not finished, or the first of all. */
export const firstShown = (achievements: Achievement[]): number =>
  Math.max(
    0,
    achievements.findIndex((achievement) => achievement.got < achievement.tiers.length && achievement.n > 0),
  );

/** The achievements as shelves of four, each with the place of its first medal. */
export function shelvesOf(achievements: Achievement[]): Array<{ first: number; medals: Achievement[] }> {
  const shelves: Array<{ first: number; medals: Achievement[] }> = [];
  for (let first = 0; first < achievements.length; first += 4)
    shelves.push({ first, medals: achievements.slice(first, first + 4) });
  return shelves;
}

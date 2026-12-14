// The seasons of the ratings: the chain keeps a rating for each season,
// and every player starts a season again from the starting rating. The
// server reads the season running from the chain (Ranking.season).
import type { Season } from "@kingofthemine/core";

/** A season's name: "Preseason" before the first season, then "Season 3". */
export function seasonName(number: number): string {
  return number === 0 ? "Preseason" : `Season ${number}`;
}

/** A wait in its largest whole unit: "3 days", "1 day", "5 hours", "12 minutes", "1 minute". */
export function timeLeft(secondsLeft: number): string {
  const unit = (amount: number, word: string) => `${amount} ${word}${amount === 1 ? "" : "s"}`;
  if (secondsLeft >= 86_400) return unit(Math.floor(secondsLeft / 86_400), "day");
  if (secondsLeft >= 3_600) return unit(Math.floor(secondsLeft / 3_600), "hour");
  return unit(Math.max(1, Math.floor(secondsLeft / 60)), "minute");
}

/**
 * The season running, over the ranking: "Season 2 · ends in 5 days",
 * "Preseason · Season 1 starts in 3 days", or the name alone while no end
 * is scheduled. `now` is in Unix seconds.
 */
export function seasonText(season: Season, now: number): string {
  const name = seasonName(season.season);
  const left = season.end - now;
  if (season.end === 0 || left <= 0) return name;
  if (season.season === 0) return `${name} · ${seasonName(1)} starts in ${timeLeft(left)}`;
  return `${name} · ends in ${timeLeft(left)}`;
}

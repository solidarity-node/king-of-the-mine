// Players as the chain keeps them: experience and
// level, ratings and rankings, names, and the "Find a player" queue.
import type { Format, Length } from "./game.ts";

/** A player's experience and level, as the chain keeps them. */
export interface Profile {
  xp: number;
  level: number;
  /** Experience gained within the current level. */
  levelXp: number;
  /** Experience the next level costs. */
  nextLevelXp: number;
  /** The title the level earned (HelpFacts.titles); "" before the first. */
  title: string;
  /** The frame around the level (HelpFacts.titles); "" before the first title. */
  frame: string;
}

/** The rankings of the chain: the rating of each format during the season running, then the level. */
export enum RankingBoard {
  Duel = 0, // 1v1 rating
  Teams = 1, // 2v2 rating
  Level = 2,
}

/** A player as the rankings show them. */
export interface RankedPlayer {
  playerId: number;
  /** The pseudonym, "" when the player has none. */
  name: string;
  /** The rating in each format during the season running, by Format: the starting rating before the player's first ranked match of the season. */
  ratings: number[];
  /** The all-time rating in each format, by Format: it carries on across the seasons. */
  allTimeRatings: number[];
  xp: number;
  level: number;
  /** Experience gained within the level, and what the next level costs. */
  levelXp: number;
  nextLevelXp: number;
  title: string;
  frame: string;
  /** The avatar the player chose (avatarArt), -1 before any. */
  avatar: number;
  /** The race of the player's last match, -1 before any. */
  race: number;
  matches: number;
  wins: number;
}

export interface RankingRow extends RankedPlayer {
  rank: number;
  /** What the ranking sorts the player by: their rating in the season, or their experience. */
  value: number;
}

/**
 * A season of the rankings, whose ratings start again at the starting rating:
 * its number, 0 for the preseason; its start, 0 for the preseason, and its end,
 * 0 while the next season is not scheduled, in Unix seconds; and the length of
 * the seasons that follow by themselves, in days (0 when none does).
 */
export interface Season {
  season: number;
  start: number;
  end: number;
  lengthDays: number;
}

/** A player's card: who they are, and their place in every ranking. */
export interface PlayerCard extends RankedPlayer {
  /** The season running, as its number: 0 for the preseason. */
  season: number;
  /** The rank in each board, by RankingBoard, in the season running for a rating; 0 outside it. */
  ranks: number[];
  /** Whether the player can enter the rankings, and choose a name and an avatar: signed in by email or with a wallet. */
  ranked: boolean;
  /** When the chain first saw the player, in Unix seconds. */
  since: number;
}

/** Where the player of a session stands in the "Find a player" queue. */
export type QueueStatus =
  | { status: "none" }
  | { status: "waiting"; since: number; botsAt: number; format: Format; length: Length }
  | { status: "found"; matchId: number };
/** Whether a name can be chosen; reason says why not. cost is what taking it costs, in diamonds: 0 for a first name. */
export interface NameCheck {
  ok: boolean;
  reason: string;
  cost: number;
}

/** A card the server saved on chain: the block of its transaction. */
export interface CardSave {
  height: number;
}

/** The top of a ranking, and the player of the session when the chain knows them. */
export interface Ranking {
  board: RankingBoard;
  /** The season running, whose ratings the rating boards rank. */
  season: Season;
  /** The number of players in the ranking. */
  total: number;
  players: RankingRow[];
  you: PlayerCard | null;
}

/** The player of a session: who they are, their level, and what each level unlocks. */
export interface PlayerProfile extends Profile {
  playerId: number;
  address: string;
  /** The level that unlocks each race, by Race. */
  raceLevels: number[];
  /** The level that unlocks each hero, by Hero. */
  heroLevels: number[];
  /** The level that unlocks each avatar, by its number in avatarArt. */
  avatarLevels: number[];
  /** The level a signed-in player needs for a ranked match. */
  rankedLevel: number;
}

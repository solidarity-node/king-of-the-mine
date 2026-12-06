// Challenges, badges, looks and nuggets. The game
// server keeps all of it; only the experience reaches the chain, with the
// result of the match that earned it.

/** One of today's three challenges: n done of `of`. Gems are counted in whole gems. */
export interface DailyChallenge {
  id: string;
  title: string;
  /** A name of the game's art (ArtName). */
  art: string;
  n: number;
  of: number;
  xp: number;
  nuggets: number;
}

/** An achievement: done once, in one tier or more; each tier earned is a medal. */
export interface Achievement {
  id: string;
  name: string;
  what: string;
  art: string;
  n: number;
  /** What each tier asks, in the unit of n. */
  tiers: number[];
  /** Tiers earned. */
  got: number;
  /** The colour of each tier: 1 bronze, 2 silver, 3 gold. An achievement of one tier is gold; of two, silver and gold. */
  medals: number[];
  /** What each tier gives, in words. */
  rewards: string[];
}

export type LookKind = "frame" | "title";

/** A look: a frame around the avatar, or a title under the name. */
export interface Look {
  id: string;
  kind: LookKind;
  name: string;
  /** Its price in nuggets; 0 when only an achievement gives it. */
  price: number;
  /** The achievement tier that gives it, "" when it is bought. */
  from: string;
  owned: boolean;
}

/**
 * The daily streak: days in a row with a challenge done, counted in
 * cycles of `cycle` days, the last day of each bringing `prize` nuggets.
 */
export interface StreakView {
  /** Days in a row with a challenge done. */
  days: number;
  /** Whether a challenge was done today. */
  today: boolean;
  /** The nuggets the last day of each cycle brings. */
  prize: number;
  /** The days of a cycle: the candles shown. */
  cycle: number;
  /** The candles lit in the current cycle, today's included once it counts. */
  lit: number;
  /** Today's candle, from 0: the one lit today, or the next one while today does not count yet. */
  candle: number;
}

export interface ChallengesView {
  /** The UTC day of today's challenges, and when the next ones come, in Unix seconds. */
  day: number;
  resetsAt: number;
  daily: DailyChallenge[];
  /** The chest of the day: open once the three are done. */
  chest: { nuggets: number; ready: boolean; opened: boolean };
  streak: StreakView;
  achievements: Achievement[];
  nuggets: number;
  looks: Look[];
  wearing: { frame: string; title: string };
}

/** A medal shown on a card: an achievement's drawing in the colour of its best tier. */
export interface Badge {
  art: string;
  name: string;
  /** 1 bronze, 2 silver, 3 gold. */
  tier: number;
}

/** What a player wears, shown on their card and next to their avatar. */
export interface PlayerLook {
  frame: string;
  title: string;
  /** The background of the card, a decoration of the shop ("stars", "vein"); absent for the plain card. */
  background?: string;
  badges: Badge[];
  /** Medals earned, and all there are. */
  medals: number;
  allMedals: number;
}

/** What a match did for a player's challenges, for the end of the match. */
export interface MatchChallenges {
  matchId: number;
  daily: Array<{ title: string; art: string; from: number; to: number; of: number }>;
  xp: number;
  nuggets: number;
  badges: Array<{ name: string; art: string; tier: number; reward: string }>;
}

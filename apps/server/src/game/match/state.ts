// The state of one match on the server: plain data,
// so that a match can be copied, saved in Postgres and read back. Production
// is never written continuously: it is integrated on demand, from a seat's
// last update to the time of the next move or read (production.ts).
//
// Conventions in every file of game/match/: `m` is the match, `t` a time in
// Unix seconds, and `s` a seat's state (SeatState). A seat's number, its
// index in m.seats, is called `seat` or ends in `Seat`. Gems are in
// milli-gems (MG), shares in basis points (BP), as in rules.ts.

import type {
  AttackKind,
  Decorations,
  EmoteEntry,
  Format,
  Goal,
  Length,
  LevelRules,
  LogEntry,
  Race,
  Skins,
  SummaryPlayer,
} from "@kingofthemine/core";
import * as R from "../rules.ts";
import { DomainError } from "../../errors.ts";

/** What every player owns when a match starts, in MG. */
export const StartingStock = 100 * R.MG;

/** A move the rules refuse; its message is shown to the player. */
export class GameError extends DomainError {}

export const fail = (message: string): never => {
  throw new GameError(message);
};

/** A list of n zeros: a seat's counts by building, hero, craft…, sized by the rules' counts. */
export const zeros = (n: number): number[] => new Array<number>(n).fill(0);

/** The slots of a seat's cooldowns, by action. Slots 2 and 5 are unused; they stay free so that stored seats keep their places. */
export const CooldownSlot = {
  Rats: 0,
  Raid: 1,
  CaveIn: 3,
  Send: 4,
  Intercept: 6,
  Trap: 7,
  Quake: 8,
  Decoy: 9,
} as const;
/** The cooldowns of a new seat: one per slot, the unused ones included. */
export const NumCooldownSlots = Math.max(...Object.values(CooldownSlot)) + 1;

export interface SeatState {
  address: string;
  playerId: number;
  /**
   * The player's number on chain: set when they join a match only for
   * friends, and once the lobby is full for a key the chain knows.
   * The result goes to that player even if the key leaves it during
   * the match.
   */
  chainId?: number;
  name: string;
  team: number;
  race: Race;
  bot: boolean;
  stock: number; // MG at lastUpdate
  lastUpdate: number; // 0 until the seat is first brought up to a time after the start
  produced: number; // MG produced during the match (tie-break)
  buildings: number[];
  effects: R.Effect[];
  /** When each action is available again, by CooldownSlot; a slot past the end of the list reads as 0 (stored seats have fewer). */
  cooldowns: number[];
  raidShieldUntil: number;
  inFlight: number;
  surrendered: boolean;
  /** When the player gave up, for the wait after a ranked match. May be absent in stored matches. */
  surrenderedAt?: number;
  upgrades: number[];
  mineBank: number; // ms of clicking in hand at minedAt
  minedAt: number;
  /**
   * What the clicking in hand is worth, in MG: each second at what a tap was
   * worth when it came into the bank (accrue). May be absent in stored
   * matches.
   */
  mineValue?: number;
  heroes: number[]; // level of each hero, 0 if not hired
  heroRank: number[]; // hiring order, 1 to 3
  heroReadyAt: number[];
  heroUntil: number[];
  wallwalk: boolean;
  /** The level needed to hire each hero, 0 when unlocked; may be absent in stored matches, every hero unlocked. */
  heroLocks?: number[];
  /** The skins the player wears in this match, set when they join; absent for the base look. */
  skins?: Skins;
  /** A story level's multipliers for this seat: absent where they are neutral. */
  mods?: R.SeatMods;
  /** The decorations the player wears: a hat, props, tap sounds, numbers; absent when none. */
  decorations?: Decorations;
  /** The shop's emotes the player owns, by number (see emoteOf in packages/core). */
  emotesOwned?: number[];
  /** What the player did in the match, by Stat, for the challenges; absent until the first count. */
  tally?: number[];
  /** The experience the player's challenges earned in this match, sent with the result. */
  bonusXP?: number;
  /** The experience the match gave the player, challenges included, counted at the settlement; absent for a bot. */
  xp?: number;
  /** The player's experience before this match, to carry it to the chain at their first result there. */
  xpBefore?: number;
  /** The path taken at each fork, by Fork: 0 before the pick, then 1 or 2; absent until the first pick. */
  paths?: number[];
  /** The workshop's crafts bought, by Craft: 1 once bought; may be absent in stored matches. */
  crafts?: number[];
  /** By Boost: until when it works, and when it can be used again; may be absent in stored matches. */
  boostUntil?: number[];
  boostReadyAt?: number[];
}

/** An attack, a convoy or a fake one on its way. */
export interface EventState {
  id: number;
  kind: AttackKind;
  from: number;
  to: number;
  cost: number;
  launched: number;
  arrive: number;
  wallwalk: boolean;
  /** A trap: its setting. */
  setting?: number;
  /** An interception: the convoy it goes for. A convoy carries its gems in `cost`. */
  convoy?: number;
  /** A fake convoy: it shows `cost` gems and carries nothing. Never in a view. */
  decoy?: boolean;
}

export interface MatchState {
  id: number;
  format: Format;
  length: Length;
  createdAt: number;
  lobbyDeadline: number;
  /** Set when the lobby fills: the countdown ends then. */
  startAt: number;
  ranked: boolean;
  cancelled: boolean;
  settled: boolean;
  winner: number; // winning team after the settlement, -1 for a draw
  endedAt: number; // set when a team surrenders
  surrenderTeam: number;
  seats: SeatState[];
  events: EventState[]; // attacks in flight, sorted by (arrive, id)
  /** The attacks that landed, as intruders in a mine, until a while after they are gone. */
  intrusions?: IntrusionState[];
  /** The last second the Guard posts tapped. */
  guardTick?: number;
  nextEventId: number;
  log: LogEntry[];
  summary: SummaryPlayer[] | null;
  /** The tunnel trolls; may be absent in stored matches. */
  trolls?: TrollState[];
  /** What the players said, the last ones. */
  emotes?: EmoteEntry[];
  /** After the settlement, the sha256 of the journal of moves, which Games keeps apart. */
  proof?: string;
  /** A story level: its length in seconds instead of the format's, the stock each player starts with, and its rules. */
  seconds?: number;
  startStock?: number;
  level?: LevelState;
  /** A match only for invited friends. */
  invite?: InviteState;
  /**
   * A match of "Find a player" between ranked players only: its
   * result goes on chain, where it changes the ratings. Every other
   * match (bots, friends, a guest or a bot in the seats) stays on the server.
   */
  onChain?: boolean;
}

/**
 * Who may take the seats of a match only for friends, by their number on
 * chain: the friends invited, on their team, until each came or said no.
 * Then bots may fill what is left. Never listed among the open lobbies.
 */
export interface InviteState {
  from: number;
  fromName: string;
  to: number[];
  names: string[];
  team: number;
  declined: number[];
}

/**
 * The rules of a story level in its match: what both
 * players may build, upgrade and hire, the attacks of the player and of the
 * bot, the goal, the hoard for 1, 2 and 3 stars, and the result once settled.
 */
export interface LevelState {
  n: number;
  name: string;
  open: number;
  attacks: number;
  botAttacks: number;
  goal: Goal;
  target: number;
  stars: [number, number, number];
  /** The level's rules and second goal; the rules may be absent in stored matches. */
  rules?: LevelRules;
  goal2?: Goal;
  target2?: number;
  result?: {
    cleared: boolean;
    stars: number;
    hoard: number;
    value: number;
    value2?: number;
    first?: boolean;
    nuggets?: number;
    title?: string;
    next?: number;
    best?: number;
  };
}

/**
 * An attack that landed in a mine: its intruders,
 * which the mine's player chases by tapping, until they leave on their own.
 * Rats eat production and give it to the attacker, thieves carry part of
 * the stock to the bridge, rocks stop a building, a trap and tremors cut
 * the mining.
 */
export interface IntrusionState {
  /** The attack's id. */
  id: number;
  kind: AttackKind;
  /** The seat it works for: the sender, or the Sentinel who sent it back. */
  from: number;
  /** The seat whose mine it is in. */
  to: number;
  landed: number;
  /** When the intruders leave on their own: the rats and rocks give up, the thieves reach the bridge. */
  until: number;
  /** Each intruder's health left, in BP of a tap; 0 once chased. */
  health: number[];
  /** An intruder's full health, in BP of a tap. */
  maxHealth: number;
  /** When each intruder was chased, 0 while it is in the mine. */
  chasedAt: number[];
  /** What each takes: a rat, production per second; a thief, the gems it carries; a trap or a tremor, the mining it cuts; a rock, 0. */
  share: number[];
  /** A cave-in: the building it stopped, and the production it took. */
  building?: number;
  loss?: number;
  /** What the thieves who reached the bridge carried away. */
  escaped?: number;
  /** A trap: its setting. */
  setting?: number;
  /** When it was over, every intruder chased or gone; 0 until then. */
  overAt: number;
}

/** A tunnel troll: it comes out `offset` seconds after the start, for `duration` seconds. */
export interface TrollState {
  offset: number;
  duration: number;
  /** Health left; -1 until it comes out. */
  hp: number;
  maxHp: number;
  chest: number;
  damage: number[];
  over: boolean;
}

/** A player about to take a seat. */
export interface Joiner {
  address: string;
  playerId: number;
  name: string;
  race: Race;
  bot: boolean;
  /** The level needed to hire each hero, 0 when unlocked. */
  heroLocks?: number[];
  skins?: Skins;
  decorations?: Decorations;
  emotesOwned?: number[];
  /** The player's number on chain, for a match only for friends; absent for a bot or when the chain does not know them. */
  chainId?: number;
}

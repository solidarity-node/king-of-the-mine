// The game's enumerations and units, shared by the game server's JSON and
// the app. Amounts are milli-gems (MG), rates MG per
// second, times Unix seconds, and players are designated by seat index.

export const MG = 1000;

export enum Format {
  Duel = 0, // 1v1
  Teams = 1, // 2v2
}

export enum Length {
  Short = 0, // 3 minutes
  Medium = 1, // 5 minutes
  Long = 2, // 15 minutes
}

export enum Race {
  Gnome = 0,
  Goblin = 1,
  Dwarf = 2,
  Sprite = 3,
}

export enum Building {
  Burrow = 0,
  Prospector = 1,
  MineShaft = 2,
  CrystalForge = 3,
  Strongbox = 4,
  /** Taps the most urgent intruder in its mine once a second; 3 at most. */
  GuardPost = 5,
  /** The giant mine of the workshop: in matches of 5 minutes and more only. */
  DeepDrill = 6,
}

/**
 * The workshop's one-time crafts, in matches of 5 minutes and more:
 * one kind of mine mines more, or the Strongboxes protect more. The values
 * are the game server's (rules.ts), not repeated here.
 */
export enum Craft {
  /** Prospectors mine more. */
  Lanterns = 0,
  /** Mine Shafts mine more. */
  Rails = 1,
  /** Crystal Forges mine more. */
  Bellows = 2,
  /** Strongboxes protect more, up to a higher cap. */
  ReinforcedStrongboxes = 3,
}

/** The workshop's boosts: used for a few seconds, then they recharge; priced on production, like the attacks. */
export enum Boost {
  /** Taps mine twice as much. */
  GemFever = 0,
  /** Buildings mine twice as much. */
  Overdrive = 1,
  /** Attacks that land bounce off. */
  CrystalShield = 2,
}

export enum Upgrade {
  Pickaxe = 0, // more gems per click, per level
  Instinct = 1, // each click also yields a share of the buildings' mining per second, per level
}

/**
 * A fork at a milestone: the player picks one of two paths, for the
 * rest of the match. Path 1 or 2; 0 before the pick.
 */
export enum Fork {
  /** At 10 Prospectors: 1 Deep Veins, 2 Cheap Picks. */
  Prospectors = 0,
  /** At Pickaxe level 3: 1 Golden Pick, 2 Steady Hand. */
  Pickaxe = 1,
  /** At Instinct level 2: 1 Sharp Instinct, 2 Final Rush. */
  Instinct = 2,
}

/** What crosses the tunnels: the attacks, and the convoys between teammates. */
export enum AttackKind {
  Rats = 0,
  Raid = 1,
  CaveIn = 2,
  /** An attack on a convoy: it steals a share of it. */
  Intercept = 3,
  /** Gems on their way to a teammate: not an attack. */
  Convoy = 4,
  /** A trap set in the target's mine: it cuts their mining while it stays, by its setting. */
  Trap = 5,
  /** The workshop's attack: tremors cut part of what the target's buildings mine while they stay. */
  Quake = 6,
}

/** The heroes of the tavern. */
export enum Hero {
  Foreman = 0, // buildings produce more; Overtime doubles them for a while
  Engineer = 1, // buildings cost less; Automaton taps twice a second
  RatTamer = 2, // Rats divert more; Pack sends a free wave of Rats
  Pilferer = 3, // raids steal more; Wallwalk: the next raid ignores Strongboxes
  Sentinel = 4, // thieves take longer to reach the bridge; Return to Sender reflects the next attack
  FerretBreeder = 5, // taps on intruders count more; Hunt chases every rat and thief in the mine
}

/** Deduced from the time; only the settlement is written. The countdown starts when the lobby is full. */
export type Status = "lobby" | "starting" | "running" | "ended" | "settled" | "cancelled";

/** How well a bot plays. */
export enum BotLevel {
  Easy = 0,
  Normal = 1,
  Hard = 2,
}

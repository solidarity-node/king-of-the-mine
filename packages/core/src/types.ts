// Types of the JSON returned by the game realm (clickerwars/v1). Amounts are
// milli-gems (MG), rates MG per second, times Unix seconds, and players
// are designated by seat index.

export const MG = 1000;

export enum Format {
  Duel = 0, // 1v1
  Teams = 1, // 2v2
}

export enum Length {
  Short = 0, // 5 minutes
  Medium = 1, // 10 minutes
  Long = 2, // 30 minutes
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
}

export enum Upgrade {
  Pickaxe = 0, // +1 gem per click, per level
  Instinct = 1, // each click also yields 10 % of the production per second, per level
}

export enum AttackKind {
  Rats = 0,
  Raid = 1,
}

/** The heroes of the tavern. */
export enum Hero {
  Foreman = 0, // buildings produce more; Overtime doubles them for a while
  Engineer = 1, // buildings cost less; Automaton clicks 3 times per second
  RatTamer = 2, // Rats divert more; Pack sends a free wave of Rats
  Pilferer = 3, // raids steal more; Wallwalk: the next raid ignores Strongboxes
  Sentinel = 4, // Hide recharges faster; Return to Sender reflects the next attack
  FerretBreeder = 5, // Ferrets cost less; Hunt drives out the Rats in the mine
}

/** One hero of a seat, as the realm computed it. */
export interface HeroView {
  /** 0 while not hired. */
  level: number;
  /** Time the active is ready again. */
  readyAt: number;
  /** End of the running active (Overtime, Automaton, Return to Sender), 0 if none. */
  until: number;
  /** Price of the next level, in MG; 0 at the last level or before hiring. */
  levelCost: number;
  /** Passive, in basis points, at the current level (level 1 before hiring), then at the next one. */
  passive: number;
  passiveNext: number;
  /** Duration of the active in seconds, 0 for an instant one; now, then at the next level. */
  duration: number;
  durationNext: number;
  /** Cooldown of the active in seconds; now, then at the next level. */
  cooldown: number;
  cooldownNext: number;
  /** What the active would give if used now, in MG per second: Overtime, Automaton, Hunt; 0 for the others. */
  value: number;
}

export type Status = "lobby" | "reveal" | "starting" | "running" | "ended" | "settled" | "cancelled";

export interface Effect {
  start: number;
  end: number;
  delta: number;
  /** The attack that caused it, 0 for a hero's active. */
  source: number;
}

export interface SeatView {
  seat: number;
  playerId: number;
  name: string;
  team: number;
  race: number; // -1 while hidden
  revealed: boolean;
  surrendered: boolean;
  stock: number;
  produced: number;
  rate: number;
  nextChangeAt: number;
  buildings: number[];
  nextCost: number[];
  /** Milestone multiplier of each building: 1, 2, 4 or 8. */
  milestone: number[];
  /** Copy count of each building's next milestone, 0 when none is left. */
  nextMilestone: number[];
  /** Production gained by the next copy of each building, in MG per second. */
  buildingGain: number[];
  /** Share of the stock protected from raids by strongboxes, in basis points. */
  protection: number;
  /** Protection after one more strongbox, in basis points. */
  protectionNext: number;
  /** Production that rats of this player landing now would divert from each seat, in MG per second (0 for teammates). */
  ratsLoss: number[];
  /** What a raid launched now by this player would steal from each seat, in MG (0 for teammates). */
  raidLoot: number[];
  /** Travel time of this player's attacks, in seconds: [Rats, Raid]. */
  attackTravel: [number, number];
  /** What one click yields now, in MG. */
  clickGain: number;
  /** What one click would yield after one more level of [Pickaxe, Instinct]. */
  clickGainAfter: [number, number];
  /** Last time gems mined by hand were credited (Mine); the next save credits at most a minute of clicking since. */
  minedAt: number;
  /** Milliseconds of clicking in hand at minedAt: the bank fills in real time, up to mineWindow seconds. */
  mineBank: number;
  /** Levels of [Pickaxe, Instinct]. */
  upgrades: [number, number];
  /** Price of the next level of [Pickaxe, Instinct], in MG. */
  upgradeCost: [number, number];
  attackCost: [number, number];
  attackReadyAt: [number, number];
  inFlight: number;
  ferretCost: number;
  ferrets: number;
  hideUntil: number;
  hideReadyAt: number;
  raidShieldUntil: number;
  effects: Effect[];
  /** Price of the next hero, in MG; 0 when the tavern is full. */
  hireCost: number;
  /** The Pilferer's Wallwalk is armed: the next raid ignores Strongboxes. */
  wallwalk: boolean;
  /** One entry per hero, in the order of the Hero enum. */
  heroes: HeroView[];
}

export interface IncomingAttack {
  id: number;
  kind: AttackKind;
  from: number;
  to: number;
  launchedAt: number;
  arriveAt: number;
}

export interface LogEntry {
  at: number;
  what: "rats" | "rats_blocked" | "raid" | "raid_blocked" | "returned" | "hunt" | "surrender";
  from: number;
  to: number;
  amount: number;
}

export interface SummaryPlayer {
  playerId: number;
  name: string;
  team: number;
  race: number;
  score: number;
  produced: number;
  eloDelta: number;
}

export interface MatchView {
  id: number;
  format: Format;
  length: Length;
  status: Status;
  now: number;
  createdAt: number;
  lobbyDeadline: number;
  revealDeadline: number;
  startAt: number;
  endAt: number;
  ranked: boolean;
  forfeitTeam: number;
  ratsDuration: number;
  hideDuration: number;
  raidShieldDuration: number;
  maxClicksPerSecond: number;
  /** Seconds of clicking one save of mined gems can credit at most. */
  mineWindow: number;
  /** Seconds after the end when the last mined gems can still be saved; Settle waits for them. */
  mineGrace: number;
  maxHeroes: number;
  maxHeroLevel: number;
  // Before settlement:
  players?: SeatView[];
  incoming?: IncomingAttack[];
  log?: LogEntry[];
  // After settlement:
  winner?: number;
  summary?: SummaryPlayer[];
}

export interface OpenMatch {
  id: number;
  format: Format;
  length: Length;
  taken: number;
  seats: number;
  free: [number, number];
  lobbyDeadline: number;
}

export interface PlayerMatch {
  id: number;
  format: Format;
  length: Length;
  status: Status;
}

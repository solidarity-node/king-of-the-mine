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

export enum AttackKind {
  Rats = 0,
  Raid = 1,
}

export type Status = "lobby" | "reveal" | "starting" | "running" | "ended" | "settled" | "cancelled";

export interface Effect {
  start: number;
  end: number;
  delta: number;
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
  /** Production gained by the next copy of each building, in MG per second. */
  buildingGain: number[];
  /** Share of the stock protected from raids by strongboxes, in basis points. */
  protection: number;
  /** Travel time of this player's attacks, in seconds: [Rats, Raid]. */
  attackTravel: [number, number];
  rushGain: number;
  rushReadyAt: number;
  attackCost: [number, number];
  attackReadyAt: [number, number];
  inFlight: number;
  ferretCost: number;
  ferrets: number;
  hideUntil: number;
  hideReadyAt: number;
  raidShieldUntil: number;
  effects: Effect[];
  powerUsed: boolean;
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
  what: "rats" | "rats_blocked" | "raid" | "raid_blocked" | "surrender";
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

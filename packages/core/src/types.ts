// Types of the JSON returned by the game realm (clickerwars/v1). Amounts are
// milli-gems (MG), rates MG per second, times Unix seconds, and players
// are designated by seat index.

export const MG = 1000;

export enum Format {
  Duel = 0, // 1v1
  Teams = 1, // 2v2
}

export enum Length {
  Short = 0, // 4 minutes
  Medium = 1, // 8 minutes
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
}

export enum Upgrade {
  Pickaxe = 0, // +1 gem per click, per level
  Instinct = 1, // each click also yields 10 % of the production per second, per level
}

/** What crosses the tunnels: the attacks, and the convoys between teammates. */
export enum AttackKind {
  Rats = 0,
  Raid = 1,
  CaveIn = 2,
  /** An attack on a convoy: it steals half of it. */
  Intercept = 3,
  /** Gems on their way to a teammate: not an attack. */
  Convoy = 4,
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

/** Deduced from the time; only the settlement is written. The countdown starts when the lobby is full. */
export type Status = "lobby" | "starting" | "running" | "ended" | "settled" | "cancelled";

export interface Effect {
  start: number;
  end: number;
  delta: number;
  /** The attack that caused it, 0 for a hero's active. */
  source: number;
  /** For a cave-in: the building it disabled one copy of. Absent for Rats and actives. */
  building?: number;
}

export interface SeatView {
  seat: number;
  playerId: number;
  name: string;
  team: number;
  race: number; // -1 while the lobby is open: races are secret until it is full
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
  /** Travel time of each attack, by AttackKind, in seconds. */
  attackTravel: [number, number, number];
  /** For each seat: the production a Cave-in from this player would disable there if it landed now; 0 for a teammate. */
  caveInLoss: number[];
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
  /** By AttackKind. */
  attackCost: [number, number, number];
  attackReadyAt: [number, number, number];
  /** A masked attack: what it costs at launch, whatever its kind, and when the next one can leave. */
  maskedCost: number;
  maskedReadyAt: number;
  /** Traps: their price, and how many wait for the next cave-in. */
  trapsCost: number;
  traps: number;
  /** When the player can send gems to a teammate again. */
  sendReadyAt: number;
  /** An interception: its price, when the next can leave, and how long it travels. */
  interceptCost: number;
  interceptReadyAt: number;
  interceptTravel: number;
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
  /** The level needed to hire each hero, 0 when unlocked; fixed when the player joined. */
  heroLocks: number[];
}

export interface IncomingAttack {
  id: number;
  /** The attack; -1 for a masked attack, to anyone but its sender, until it lands. */
  kind: AttackKind | -1;
  /** A masked attack: its kind stays secret until it lands. */
  masked: boolean;
  /** For a convoy, the gems it carries; for an interception, the convoy it goes for. */
  gems?: number;
  convoy?: number;
  from: number;
  to: number;
  launchedAt: number;
  arriveAt: number;
}

/** What a player can say in a match: a fixed list, so nobody can write anything hurtful. */
export const emotes = ["Good game!", "Nice one!", "Oops!", "Watch out!", "Help me!", "Thanks!"] as const;

export interface EmoteEntry {
  at: number;
  seat: number;
  /** Its number in `emotes`. */
  emote: number;
}

/** A tunnel troll: announced from the start, it stays from `at` to `until`. */
export interface TrollView {
  at: number;
  until: number;
  /** Health left; -1 before it comes out. */
  hp: number;
  maxHp: number;
  /** What it drops when it falls, in MG: shared by the hits. */
  chest: number;
  /** The hits of each seat. */
  damage: number[];
  /** Whether it is gone: fallen, or left. */
  over: boolean;
}

export interface LogEntry {
  at: number;
  what:
    | "rats"
    | "rats_blocked"
    | "raid"
    | "raid_blocked"
    | "cave_in"
    | "cave_in_trapped"
    | "cave_in_empty"
    | "send"
    | "convoy"
    | "intercept"
    | "intercept_trapped"
    | "intercept_missed"
    | "troll_up"
    | "troll_down"
    | "troll_pillage"
    | "returned"
    | "hunt"
    | "surrender";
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
  /** Experience the match gave, once the result is on chain. */
  xp?: number;
}

/** A player's experience and level, as the chain keeps them. */
export interface Profile {
  xp: number;
  level: number;
  /** Experience gained within the current level. */
  levelXp: number;
  /** Experience the next level costs. */
  nextLevelXp: number;
  /** Earned from level 10: "Tunneler", "Gem Hunter", "Gem Baron", "Mountain King"; "" before. */
  title: string;
  /** The frame around the level: "bronze", "silver", "gold", "crystal", or "". */
  frame: string;
}

/** How well a bot plays. */
export enum BotLevel {
  Easy = 0,
  Normal = 1,
  Hard = 2,
}

/** The rankings of the chain: the rating of each format, then the level. */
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
  /** The rating in each format, by Format. */
  ratings: number[];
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
}

/** A player's card: who they are, and their place in every ranking. */
export interface PlayerCard extends RankedPlayer {
  /** The rank in each board, by RankingBoard; 0 outside it. */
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

/** Whether a name can be chosen; reason says why not. */
export interface NameCheck {
  ok: boolean;
  reason: string;
}

/** The top of a ranking, and the player of the session when the chain knows them. */
export interface Ranking {
  board: RankingBoard;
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
}

export interface MatchView {
  id: number;
  format: Format;
  length: Length;
  status: Status;
  now: number;
  createdAt: number;
  lobbyDeadline: number;
  startAt: number;
  endAt: number;
  ranked: boolean;
  forfeitTeam: number;
  ratsDuration: number;
  hideDuration: number;
  raidShieldDuration: number;
  /** How long a cave-in disables a building, in seconds. */
  caveInDuration: number;
  /** The share of an express send that is destroyed, in basis points: the teammate receives the rest. */
  sendFeeBP: number;
  /** What the players said in the last seconds. */
  emotes?: EmoteEntry[];
  /** After the settlement: the sha256 of the match's journal of moves, kept on chain with the result. */
  proof?: string;
  /** The trolls of the match, announced from the start. */
  trolls?: TrollView[];
  /** The share of a convoy that is destroyed, and how long it travels. */
  convoyFeeBP: number;
  convoyTravel: number;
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
  /** Whether the result is on chain yet: the server records it a few seconds after the settlement. */
  recorded?: boolean;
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

// The view of a match the game server returns: the
// seats, the attacks on their way, the intruders, the trolls and the log,
// with the values of the rules the app shows. Amounts are milli-gems (MG),
// rates MG per second, times Unix seconds.
import type { AttackKind, Building, Format, Length, Race, Status, TrapSetting } from "./game.ts";
import type { Decorations, Skins } from "./shop.ts";
import type { MatchCampaign } from "./campaign.ts";
import type { MatchInvite } from "./friends.ts";

/** One hero of a seat, as the game server computed it. */
export interface HeroView {
  /** 0 while not hired. */
  level: number;
  /** Time the active is ready again. */
  readyAt: number;
  /** End of the running active (Overtime, Automaton, Return to Sender), 0 if none. */
  until: number;
  /** Until when a boost that does not add up with the active holds it back (Overtime while Overdrive works), 0 if none. */
  blockedUntil: number;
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
  /** What the active would give if used now: Overtime and Automaton, in MG per second; Hunt, the rats and thieves it would chase; 0 for the others. */
  value: number;
}

export interface Effect {
  start: number;
  end: number;
  delta: number;
  /** The attack that caused it, 0 for a hero's active. */
  source: number;
  /** For a cave-in: the building it disabled one copy of. Absent for Rats and actives. */
  building?: Building;
  /** For Rats: which rat of the wave it is; chasing that rat ends it. */
  intruder?: number;
}

export interface SeatView {
  seat: number;
  playerId: number;
  name: string;
  team: number;
  /** -1 while the lobby is open: races are secret until it is full. */
  race: Race | -1;
  revealed: boolean;
  /** The skins this player wears in the match; absent for the base look. */
  skins?: Skins;
  /** The decorations this player wears in the match (hat, props, taps, numbers, victory); absent when none. */
  decorations?: Decorations;
  /** The shop's emotes this player can say, by number (see emoteOf). */
  emotesOwned?: number[];
  /** A bot's seat: it does not vote to surrender, it follows its team's players. */
  bot?: boolean;
  surrendered: boolean;
  stock: number;
  produced: number;
  rate: number;
  nextChangeAt: number;
  buildings: number[];
  nextCost: number[];
  /** By Building: what its milestones reached multiply its mining by (MatchView.milestoneBP for each one). */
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
  /** Travel time of the Rats, the Raid and the Cave-in (AttackKind 0 to 2), in seconds; the others have their own fields (trapTravel, interceptTravel, quakeTravel). */
  attackTravel: [number, number, number];
  /** For each seat: the production a Cave-in from this player would disable there if it landed now; 0 for a teammate. */
  caveInLoss: number[];
  /** What one tap yields now, in MG. */
  tapGain: number;
  /** What one tap would yield after one more level of [Pickaxe, Instinct]. */
  tapGainAfter: [number, number];
  /** By Fork: the path taken, 1 or 2, or 0 before the pick. */
  paths: number[];
  /** By Fork: whether the player can take a path now (the milestone reached, no path yet). */
  forkOpen: boolean[];
  /** In a story level: what this seat may build, upgrade and hire (LevelDef.open), the attacks it may send (bits by AttackKind), and whether it may tap the crystal and chase by hand (LevelDef.flags). */
  allowed?: { open: number; attacks: number; tap: boolean; chase: boolean };
  /**
   * By Fork, then path (index 0 for path 1): what the path would give now,
   * in MG. Deep Veins: per second; Cheap Picks: off the next Prospector;
   * the tap paths: per tap (Final Rush: per tap in its last seconds).
   */
  pathGain: number[][];
  /** Last time gems mined by hand were credited (Mine); the next save credits at most a minute of tapping since. */
  minedAt: number;
  /** Milliseconds of tapping in hand at minedAt: the bank fills in real time, up to mineWindow seconds. */
  mineBank: number;
  /** The whole taps the bank held at minedAt, what a chase or a hit on a troll can spend: a second of the bank holds maxTapsPerSecond taps. */
  mineBankTaps: number;
  /** What the server credited for this player's taps in all, in milli-gems: the app compares it with what it sent (TapBatcher). */
  mined: number;
  /** Levels of [Pickaxe, Instinct]. */
  upgrades: [number, number];
  /** Price of the next level of [Pickaxe, Instinct], in MG. */
  upgradeCost: [number, number];
  /** The price of the Rats, the Raid and the Cave-in (AttackKind 0 to 2), in MG; the others have their own fields (trapCost, interceptCost, quakeCost). */
  attackCost: [number, number, number];
  /** When the Rats, the Raid and the Cave-in (AttackKind 0 to 2) can leave again. */
  attackReadyAt: [number, number, number];
  /** When the player can send gems to a teammate again. */
  sendReadyAt: number;
  /** A trap: its price, when the next can leave, and how long it travels. */
  trapCost: number;
  trapReadyAt: number;
  trapTravel: number;
  /** By target seat, then by TrapSetting: the taps a trap set now would take that player to clear (empty for teammates). */
  trapTaps: number[][];
  /** By target seat, then by TrapSetting: what a trap set now would cut from that player's mining each second, in MG (empty for teammates). */
  trapLoss: number[][];
  /** An interception: its price, when the next can leave, and how long it travels. */
  interceptCost: number;
  interceptReadyAt: number;
  interceptTravel: number;
  /** A fake convoy: its price, and when the next can leave. */
  decoyCost: number;
  decoyReadyAt: number;
  /** The workshop: whether this match opens it (MatchView.workshopLengths), then its crafts, boosts and Quake. */
  workshop: boolean;
  /** By Craft: 1 once bought, else 0. */
  crafts: number[];
  /** By Craft: its price, 0 once bought or when the workshop is closed. */
  craftCost: number[];
  /** By Craft: the production it would add now, in MG per second (0 for the Reinforced Strongboxes). */
  craftGain: number[];
  /** What the Strongboxes owned would protect with the Reinforced Strongboxes, in basis points. */
  protectionReinforced: number;
  /**
   * By Boost: its price now, when it can be used again, until when it works
   * (0 when it is not working), until when a hero's active that does not add
   * up with it holds it back (Overdrive while Overtime works; 0 when nothing
   * does), how long it works and recharges, in seconds.
   */
  boosts: Array<{
    cost: number;
    readyAt: number;
    until: number;
    blockedUntil: number;
    lasts: number;
    cooldown: number;
  }>;
  /** By Boost, what it would give if used now, in MG: Gem Fever's extra taps, Overdrive's extra mining; 0 for the shield. */
  boostGain: number[];
  /** The Quake: its price, when the next can leave, how long it travels and its tremors stay, in seconds. */
  quakeCost: number;
  quakeReadyAt: number;
  quakeTravel: number;
  quakeLasts: number;
  /** For each seat: what a Quake from this player landing now would cut there each second, in MG (0 for a teammate). */
  quakeLoss: number[];
  inFlight: number;
  /** What one tap of this player takes from an intruder's health, in BP of a tap: more for some races and heroes; 0 for another player's seat while races are secret. */
  tapPower: number;
  /** How long thieves take to reach the bridge from this player's mine, in seconds. */
  thievesRun: number;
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
  kind: AttackKind;
  /** For a trap, its setting. */
  setting?: TrapSetting;
  /** For a convoy, the gems it carries; for an interception, the convoy it goes for. */
  gems?: number;
  /** For a convoy, what an interception landing on it would steal, in MG. */
  interceptGems?: number;
  convoy?: number;
  from: number;
  to: number;
  launchedAt: number;
  arriveAt: number;
}

/**
 * An attack that landed in a mine: its intruders,
 * which the mine's player chases by tapping. Rats each eat a share of the
 * production and give it to the attacker; thieves each carry a share of the
 * loot to the bridge; rocks stop a building until the last one is chased.
 */
export interface IntrusionView {
  /** The attack's id: chase moves name it. */
  id: number;
  kind: AttackKind;
  /** The seat it works for. */
  from: number;
  /** The seat whose mine it is in. */
  to: number;
  landedAt: number;
  /** When the intruders still in the mine leave on their own: rats and rocks give up, thieves cross the bridge. */
  until: number;
  /** Each intruder's health left, in BP of a tap (see SeatView.tapPower); 0 once chased. */
  health: number[];
  /** An intruder's full health, in BP of a tap. */
  maxHealth: number;
  /** When each intruder was chased; 0 while it is in the mine. */
  chasedAt: number[];
  /** What each takes: a rat, MG per second; a thief, the MG it carries; a rock, 0. */
  share: number[];
  /** A cave-in: the building its rocks stop, and the production it takes while they stand. */
  building?: Building;
  loss?: number;
  /** A trap: its setting. */
  setting?: TrapSetting;
  /** When every intruder was chased or gone; 0 before. */
  overAt: number;
  /** What it took from the mine so far, in MG, and what it would have taken left alone. */
  taken: number;
  potential: number;
  /**
   * Its place in the order its mine's intrusions are chased in, 0
   * first: the Guard posts and the Chase button take them in that order. It
   * stays true until the next read, whatever is chased meanwhile.
   */
  urgency: number;
}

export interface EmoteEntry {
  at: number;
  seat: number;
  /** Its number: in `emotes`, then in `premiumEmotes` (see emoteOf). */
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
    | "raid"
    | "raid_blocked"
    | "cave_in"
    | "cave_in_empty"
    | "send"
    | "convoy"
    | "intercept"
    | "raid_escaped"
    | "trap"
    | "quake"
    | "shielded"
    | "decoy"
    | "intercept_decoy"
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
  race: Race | -1;
  score: number;
  produced: number;
  eloDelta: number;
  /** Experience the match gave: once the result is on chain for a ranked match, at once for the others. */
  xp?: number;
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
  /** Whether the chain counted the match as ranked: false until its result is there. */
  ranked: boolean;
  /** A match of "Find a player" between ranked players: its result goes on chain, with the ratings. The others stay on the server. */
  onChain?: boolean;
  /** In a ranked match, the seconds "Find a player" stays closed to a player who gives it up. */
  leaveWait?: number;
  surrenderTeam: number;
  ratsDuration: number;
  /** The last seconds of the match when Final Rush doubles taps. */
  finalRushSeconds: number;
  /** A story level: its goal, how far the player is, and after the settlement the result. */
  campaign?: MatchCampaign;
  /** What chasing a whole attack costs its target, as a share of the attack's price, in basis points: the taps go to intruders, not to the crystal. */
  chaseShareBP: number;
  /** By TrapSetting, the settings of a trap in this match: how much of the target's mining it cuts, in basis points, for how long, and its taps against the base, in basis points. */
  trapSettings: Array<{ cutBP: number; lasts: number; tapsBP: number }>;
  raidShieldDuration: number;
  /** How long a cave-in disables a building, in seconds. */
  caveInDuration: number;
  /** The share of an express send that is destroyed, in basis points: the teammate receives the rest. */
  sendFeeBP: number;
  /** The fewest gems a send or a convoy may carry, in MG. */
  minSend: number;
  /** The share of a convoy an interception steals, in basis points. */
  interceptShareBP: number;
  /** What a troll still standing when it leaves takes from the player who hit it least, in basis points of what their Strongboxes do not protect. */
  trollLootBP: number;
  /** What a craft of the workshop makes its mines mine, in basis points of what they mined. */
  craftMineBP: number;
  /** The lengths whose matches open the workshop. */
  workshopLengths: Length[];
  /** What each milestone reached multiplies a building's mining by, in basis points. */
  milestoneBP: number;
  /** What Overtime makes of the buildings' mining while it works, in basis points; HeroView.value says what it would add now, in MG per second. */
  overtimeBP: number;
  /** What Gem Fever makes of a tap while it works, in basis points; SeatView.boostGain says what it would add now. */
  gemFeverBP: number;
  /** What Overdrive makes of the buildings' mining while it works, in basis points; SeatView.boostGain says what it would add now. */
  overdriveBP: number;
  /** What a cave-in that finds no building to hit gives back to its sender, in basis points of its price. */
  caveInRefundBP: number;
  /** How many attacks a player can have on their way at once. */
  maxInFlight: number;
  /** By AttackKind: how many intruders an attack of that kind brings into a mine (0 for a convoy and an interception). */
  intruders: number[];
  /** What the players said in the last seconds. */
  emotes?: EmoteEntry[];
  /** A match only for invited friends: never listed, and only they take its seats until they all came or said no. */
  invite?: MatchInvite;
  /** After the settlement: the sha256 of the match's journal of moves, kept on chain with the result. */
  proof?: string;
  /** The trolls of the match, announced from the start. */
  trolls?: TrollView[];
  /** The share of a convoy that is destroyed, and how long it travels. */
  convoyFeeBP: number;
  convoyTravel: number;
  maxTapsPerSecond: number;
  /** Seconds of tapping one save of mined gems can credit at most. */
  mineWindow: number;
  /** Seconds after the end when the last mined gems can still be saved; Settle waits for them. */
  mineGrace: number;
  maxHeroes: number;
  /** How many Guard posts a player can build. */
  maxGuardPosts: number;
  /** Seconds between two taps of a Guard post while an intruder is in its mine. */
  guardTapEvery: number;
  /** What a Guard post's tap takes from an intruder's health, in BP of a tap. */
  guardTapBP: number;
  /** The most moves a player sends together (POST /matches/{id}/moves): a batch of chases names each intruder tapped. */
  maxMoves: number;
  maxHeroLevel: number;
  // Before settlement:
  players?: SeatView[];
  incoming?: IncomingAttack[];
  /** The attacks that landed, as intruders in a mine, and the last 30 that are over. */
  intrusions?: IntrusionView[];
  log?: LogEntry[];
  // After settlement:
  winner?: number;
  summary?: SummaryPlayer[];
  /** Whether the result is final: on chain for a match that goes there, a few seconds after the settlement; at once for the others. */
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

/**
 * The numbers of the How to play cards, read from the server's rules
 * (GET /help) so that the page never says what the rules no longer do.
 */
export interface HelpFacts {
  /** The lengths a new match may have, in seconds. */
  lengths: number[];
  /** By Length, how long a match of each lasts, in seconds, offered or not. */
  seconds: number[];
  tapsPerSecond: number;
  maxHeroes: number;
  /** The counts of a building at which a milestone multiplies its mining. */
  milestones: number[];
  /** The Prospectors' first milestone in each length of `lengths`: sooner in a short match. */
  prospectorMilestones: number[];
  /** What a milestone multiplies a building's mining by, in basis points. */
  milestoneBP: number;
  /**
   * The Burrow, the Prospector, the Mine Shaft and the Crystal Forge: the first one's price at the
   * reference (5 minutes), its price in each length of `lengths`, and what one mines a second,
   * in milli-gems.
   */
  buildings: Array<{ building: Building; cost: number; costs: number[]; rate: number }>;
  trollsPerMatch: number;
  /** The lengths a new match may have, as Length, in the order of `lengths`. */
  offered: Length[];
  /** The lengths whose matches open the workshop. */
  workshopLengths: Length[];
  /** What each race does differently, as the race cards say it. */
  races: Array<{ race: Race; perks: string }>;
  /** The level a signed-in player needs to play ranked matches. */
  rankedLevel: number;
  /** The titles and frames levels earn, from the lowest level. */
  titles: Array<{ level: number; title: string; frame: string }>;
  /** The rating of a player before their first ranked match in a format. */
  startingRating: number;
  /** What a player name may be: its shortest and longest length, every character it may use, and the level a player reaches before choosing their first one. */
  names: { min: number; max: number; allowed: string; level: number };
}

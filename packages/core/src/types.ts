// Types of the JSON the game server returns. Amounts are
// milli-gems (MG), rates MG per second, times Unix seconds, and players
// are designated by seat index.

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
 * one kind of mine mines 50 % more, or the Strongboxes protect more.
 */
export enum Craft {
  /** Prospectors mine 50 % more. */
  Lanterns = 0,
  /** Mine Shafts mine 50 % more. */
  Rails = 1,
  /** Crystal Forges mine 50 % more. */
  Bellows = 2,
  /** Strongboxes protect 30 % more, up to 80 % (90 % for the Rock Golems). */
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
  Pickaxe = 0, // +0.5 gem per click, per level
  Instinct = 1, // each click also yields 3 % of the buildings' mining per second, per level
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
  /** An attack on a convoy: it steals half of it. */
  Intercept = 3,
  /** Gems on their way to a teammate: not an attack. */
  Convoy = 4,
  /** A trap set in the target's mine: it cuts their mining while it stays, by its setting. */
  Trap = 5,
  /** The workshop's attack: tremors cut half of what the target's buildings mine while they stay. */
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
  /** What the active would give if used now: Overtime and Automaton, in MG per second; Hunt, the rats and thieves it would chase; 0 for the others. */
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
  /** For Rats: which rat of the wave it is; chasing that rat ends it. */
  intruder?: number;
}

/** What a skin dresses: each category is worn on its own, and themes mix. */
export const skinCategories = [
  "crystal",
  "burst",
  "island",
  "mascot",
  "pickaxe",
  "attacks",
  "buildings",
  "heroes",
] as const;
export type SkinCategory = (typeof skinCategories)[number];
/** The theme each category wears: "base" for the look of the game, or "lava", "frost", "moss", "founder". */
export type Skins = Record<SkinCategory, string>;

/**
 * The decorations of the nugget shop: small looks bought with
 * nuggets, one worn per slot. "hat" sits on the mascot; "front" and "back"
 * are props at the rim of the island, away from intruders; "tap" is the sound
 * of a tap on the crystal and "numbers" the style of the gain that flies
 * from it (both only for their owner); "card" is the background of the
 * miner's card; "victory" plays on the results screen after a win.
 */
export const decorSlots = ["hat", "front", "back", "tap", "numbers", "card", "victory"] as const;
export type DecorSlot = (typeof decorSlots)[number];
/**
 * What a player wears in each slot, by look: hat "party", "helmet", "crown",
 * "winter"; front "mushrooms", "minecart", "snowman"; back "lantern",
 * "banner"; tap "pop", "coin", "bell", "crunch"; numbers "comic", "pixel",
 * "gold"; card "stars", "vein"; victory "wiggle". A slot left out is the base look.
 */
export type Decorations = Partial<Record<DecorSlot, string>>;

export interface SeatView {
  seat: number;
  playerId: number;
  name: string;
  team: number;
  race: number; // -1 while the lobby is open: races are secret until it is full
  revealed: boolean;
  /** The skins this player wears in the match; absent for the base look. */
  skins?: Skins;
  /** The decorations this player wears in the match (hat, props, taps, numbers, victory); absent when none. */
  decorations?: Decorations;
  /** The shop's emotes this player can say, by number (see emoteOf). */
  emotesOwned?: number[];
  /** A bot's seat: it does not vote to give up, it follows its team's players. */
  bot?: boolean;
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
  /** By Fork: the path taken, 1 or 2, or 0 before the pick. */
  paths: number[];
  /** By Fork: whether the player can take a path now (the milestone reached, no path yet). */
  forkOpen: boolean[];
  /** In a story level: what this seat may build, upgrade and hire (LevelDef.open), the attacks it may send (bits by AttackKind), and whether it may tap the crystal and chase by hand (LevelDef.flags). */
  allowed?: { open: number; attacks: number; tap: boolean; chase: boolean };
  /**
   * By Fork, then path (index 0 for path 1): what the path would give now,
   * in MG. Deep Veins: per second; Cheap Picks: off the next Prospector;
   * the click paths: per tap (Final Rush: per tap in its last seconds).
   */
  pathGain: number[][];
  /** Last time gems mined by hand were credited (Mine); the next save credits at most a minute of clicking since. */
  minedAt: number;
  /** Milliseconds of clicking in hand at minedAt: the bank fills in real time, up to mineWindow seconds. */
  mineBank: number;
  /** What the server credited for this player's taps in all, in milli-gems: the app compares it with what it sent (ClickBatcher). */
  mined: number;
  /** Levels of [Pickaxe, Instinct]. */
  upgrades: [number, number];
  /** Price of the next level of [Pickaxe, Instinct], in MG. */
  upgradeCost: [number, number];
  /** By AttackKind. */
  attackCost: [number, number, number];
  attackReadyAt: [number, number, number];
  /** When the player can send gems to a teammate again. */
  sendReadyAt: number;
  /** A trap: its price, when the next can leave, and how long it travels. */
  trapCost: number;
  trapReadyAt: number;
  trapTravel: number;
  /** By target seat, then by setting: the taps a trap set now would take that player to clear (empty for teammates). */
  trapTaps: number[][];
  /** An interception: its price, when the next can leave, and how long it travels. */
  interceptCost: number;
  interceptReadyAt: number;
  interceptTravel: number;
  /** A fake convoy: its price, and when the next can leave. */
  decoyCost: number;
  decoyReadyAt: number;
  /** The workshop: whether this match opens it (5 minutes and more), then its crafts, boosts and Quake. */
  workshop: boolean;
  /** By Craft: 1 once bought, else 0. */
  crafts: number[];
  /** By Craft: its price, 0 once bought or when the workshop is closed. */
  craftCost: number[];
  /** By Craft: the production it would add now, in MG per second (0 for the Reinforced Strongboxes). */
  craftGain: number[];
  /** What the Strongboxes owned would protect with the Reinforced Strongboxes, in basis points. */
  protectionReinforced: number;
  /** By Boost: its price now, when it can be used again, until when it works (0 when it is not working), how long it works and recharges, in seconds. */
  boosts: Array<{ cost: number; readyAt: number; until: number; lasts: number; cooldown: number }>;
  /** By Boost, what it would give if used now, in MG: Gem Fever's extra taps at 6 a second, Overdrive's extra mining; 0 for the shield. */
  boostGain: number[];
  /** The Quake: its price, when the next can leave, how long it travels and its tremors stay, in seconds. */
  quakeCost: number;
  quakeReadyAt: number;
  quakeTravel: number;
  quakeLasts: number;
  /** For each seat: what a Quake from this player landing now would cut there each second, in MG (0 for a teammate). */
  quakeLoss: number[];
  inFlight: number;
  /** What one tap of this player takes from an intruder's health, in BP of a tap: 10000 for most, double for a Dwarf, more with the Ferret Breeder. */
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
  /** For a trap, its setting: 0 Jaw trap, 1 Glue trap, 2 Brambles. */
  setting?: number;
  /** For a convoy, the gems it carries; for an interception, the convoy it goes for. */
  gems?: number;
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
  building?: number;
  loss?: number;
  /** A trap: its setting. */
  setting?: number;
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

/** What a player can say in a match: a fixed list, so nobody can write anything hurtful. */
export const emotes = ["Good game!", "Nice one!", "Oops!", "Watch out!", "Help me!", "Thanks!"] as const;

/**
 * The emotes sold in the shop, after the six free ones: an emote's
 * number is its place in `emotes`, then in this list. A phrase shows in a
 * bubble; a gesture plays on the player's island. Never free text.
 */
export const premiumEmotes: ReadonlyArray<{ id: string; text?: string; gesture?: string; name: string }> = [
  { id: "phrase-is-that-all", text: "Is that all?", name: "“Is that all?”" },
  { id: "phrase-gem-rain", text: "Gem rain!", name: "“Gem rain!”" },
  { id: "phrase-too-slow", text: "Too slow!", name: "“Too slow!”" },
  { id: "gesture-dance", gesture: "dance", name: "Dance" },
  { id: "gesture-laugh", gesture: "laugh", name: "Laugh" },
  { id: "gesture-wave", gesture: "wave", name: "Wave" },
  { id: "gesture-fist", gesture: "fist", name: "Fist up" },
  { id: "lava-gesture", gesture: "stomp", name: "Lava stomp" },
  { id: "frost-gesture", gesture: "shiver", name: "Frost shiver" },
  // Bought with nuggets. Always added at the end: an emote's number must not move.
  { id: "phrase-rematch", text: "Rematch?", name: "“Rematch?”" },
  { id: "phrase-shiny", text: "Shiny!", name: "“Shiny!”" },
  { id: "phrase-hold-my-pickaxe", text: "Hold my pickaxe", name: "“Hold my pickaxe”" },
  { id: "phrase-not-my-gems", text: "Not my gems!", name: "“Not my gems!”" },
];

/** What a bubble says for emote number n: its phrase, or the name of its gesture. */
export function emoteLabel(n: number): string {
  const e = emoteOf(n);
  if (!e) return "";
  return e.text ?? `✦ ${premiumEmotes[n - emotes.length]?.name ?? ""}`;
}

/** The text or gesture of emote number n: a free phrase, then the shop's. */
export function emoteOf(n: number): { text?: string; gesture?: string } | null {
  if (n >= 0 && n < emotes.length) return { text: emotes[n] };
  return premiumEmotes[n - emotes.length] ?? null;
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
/** What clears a story level; its target says how much. */
export enum Goal {
  /** Win the duel. */
  Win = 0,
  /** Mine the target, in MG, by hand. */
  HandMined = 1,
  /** Own the target number of Prospectors at the end. */
  Prospectors = 2,
  /** Chase the target number of intruders out of your mine. */
  Chase = 3,
  /** Lose less than the target, in MG, to raids. */
  RaidLoss = 4,
  /** Knock out the target number of trolls. */
  Trolls = 5,
  /** Win with at least one hero hired. */
  WinWithHero = 6,
}

/** Bits of LevelDef.open beyond the buildings, which take the bit of their number (Prospector 1 to Guard post 5). */
export const OpenPickaxe = 1 << 8;
export const OpenInstinct = 1 << 9;
export const OpenHeroes = 1 << 10;

/** Bits of LevelDef.flags: what a level closes for the player, beyond `open` and `attacks`. */
export const NoTap = 1 << 0; // tapping the crystal: the buildings mine alone
export const NoChase = 1 << 1; // chasing by hand: only Guard posts chase
export const LevelFlags = NoTap | NoChase;
/** LevelDef.you when the player chooses their race, and LevelDef.goal2 for no second goal. */
export const AnyRace = -1;
export const NoGoal = -1;
/** A level's multipliers (tapBP, buildBP, prodBP, botProdBP), in basis points: 10 000 leaves a thing as it is. */
export const NeutralBP = 10_000;
export const ModMinBP = 2_500;
export const ModMaxBP = 40_000;

/**
 * A level of the story mode, as the campaign realm keeps it: the
 * bot's race and level, the length, the starting stock (MG), what both
 * players may build and hire (open), the attacks of the player and of the
 * bot (bits by AttackKind), the trolls, the goal, the hoard (MG) for 1, 2
 * and 3 stars, and what the first clear gives.
 */
export interface LevelDef {
  n: number;
  chapter: number;
  name: string;
  line: string;
  race: number;
  bot: number;
  seconds: number;
  stock: number;
  open: number;
  attacks: number;
  botAttacks: number;
  trolls: number;
  goal: Goal;
  target: number;
  stars: [number, number, number];
  nuggets: number;
  title: string;
  /** The level's rules beyond the above, neutral by default: see LevelRules. */
  you: number;
  tapBP: number;
  buildBP: number;
  prodBP: number;
  botProdBP: number;
  botStock: number;
  flags: number;
  /** A second goal to reach as well, NoGoal for none, and its target. */
  goal2: Goal | typeof NoGoal;
  target2: number;
}

/**
 * The rules a level adds: the race the player must play (AnyRace:
 * their choice); what the player's taps on the crystal mine, the price of
 * their buildings and what their buildings produce, then what the bot's
 * buildings produce, in BP; the bot's starting stock (MG); and what the
 * level closes (flags: NoTap, NoChase).
 */
export type LevelRules = Pick<LevelDef, "you" | "tapBP" | "buildBP" | "prodBP" | "botProdBP" | "botStock" | "flags">;

/** A level's rules and second goal when it adds none; the bot's stock is the player's. */
export function neutralRules(stock: number): LevelRules & Pick<LevelDef, "goal2" | "target2"> {
  return {
    you: AnyRace,
    tapBP: NeutralBP,
    buildBP: NeutralBP,
    prodBP: NeutralBP,
    botProdBP: NeutralBP,
    botStock: stock,
    flags: 0,
    goal2: NoGoal,
    target2: 0,
  };
}

/** The story mode for a player: the chapters and levels, and the stars won at each level (0 before it is cleared). */
export interface CampaignView {
  chapters: string[];
  levels: LevelDef[];
  best: number[];
  /** Whether the levels were read from the chain; when it does not answer, the server's own copy. */
  fromChain: boolean;
  realm: string;
}

/** A story level in a match: its goal, how far the player is (in the goal's unit), and its result once settled. */
export interface MatchCampaign {
  level: number;
  name: string;
  goal: Goal;
  target: number;
  /** What the bot may send (bits by AttackKind), to name the intruders of the goal. */
  botAttacks: number;
  value: number;
  stars: [number, number, number];
  /** The second goal, if the level has one, and how far the player is. */
  goal2?: Goal;
  target2?: number;
  value2?: number;
  /** The level's rules, for the app's chips. */
  rules: LevelRules;
  result?: LevelResult;
}

/** How a story level went: cleared or not, the stars (0 to 3), the hoard and the goal's value at the end, and what the first clear gave. */
export interface LevelResult {
  cleared: boolean;
  stars: number;
  hoard: number;
  value: number;
  /** The second goal's value at the end, if the level has one. */
  value2?: number;
  /** Set by the server's campaign: whether this was the first clear, what it gave, and the level that opens next (0 for none). */
  first?: boolean;
  nuggets?: number;
  title?: string;
  next?: number;
  best?: number;
}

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
  /** The level a signed-in player needs for a ranked match. */
  rankedLevel: number;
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
  forfeitTeam: number;
  ratsDuration: number;
  /** The last seconds of the match when Final Rush doubles taps. */
  finalRushSeconds: number;
  /** A story level: its goal, how far the player is, and after the settlement the result. */
  campaign?: MatchCampaign;
  /** What chasing a whole attack costs its target, as a share of the attack's price, in basis points: the taps go to intruders, not to the crystal. */
  chaseShareBP: number;
  /** The settings of a trap in this match: how much of the target's mining it cuts, in basis points, for how long, and its taps against the base, in basis points. */
  trapSettings: Array<{ cutBP: number; lasts: number; tapsBP: number }>;
  raidShieldDuration: number;
  /** How long a cave-in disables a building, in seconds. */
  caveInDuration: number;
  /** The share of an express send that is destroyed, in basis points: the teammate receives the rest. */
  sendFeeBP: number;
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
  maxClicksPerSecond: number;
  /** Seconds of clicking one save of mined gems can credit at most. */
  mineWindow: number;
  /** Seconds after the end when the last mined gems can still be saved; Settle waits for them. */
  mineGrace: number;
  maxHeroes: number;
  /** How many Guard posts a player can build. */
  maxGuardPosts: number;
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

/** Who invited whom to a match only for friends, by their number on chain; names as they were at the invite. */
export interface MatchInvite {
  from: number;
  fromName: string;
  to: number[];
  names: string[];
  /** The team the friends invited join: the other one in a 1v1, the inviter's in a 2v2. */
  team: number;
  /** The friends who said no. */
  declined: number[];
  /** The friends invited who have neither come nor said no: until then, bots cannot fill the seats. */
  pending: number;
}

/** Where a friend is: in the app in the last minute, in a match, or neither. */
export type FriendStatus = "online" | "match" | "offline";

/** A friend, a request or the player themselves, as the friends sheet shows them. */
export interface FriendView {
  /** The player's number on chain. */
  playerId: number;
  /** The pseudonym, "" when the player has none. */
  name: string;
  avatar: number;
  race: number;
  level: number;
  /** The rating in each format, by Format. */
  ratings: number[];
  status: FriendStatus;
  /** When the server last saw them in the app, in Unix seconds; 0 when it has not since it started. */
  seenAt: number;
  /** The match they play now, and when it ends. */
  matchId?: number;
  matchEndAt?: number;
  /** When the friendship or the request was made, in Unix seconds. */
  since: number;
}

/** An invite to a match only for friends, waiting for an answer. */
export interface FriendInvite {
  matchId: number;
  from: number;
  fromName: string;
  format: Format;
  length: Length;
  lobbyDeadline: number;
}

/** The friends of the session's player: friends, requests both ways, and the invites waiting for them. */
export interface FriendsView {
  /** Why the player cannot have friends yet: "signin" for a guest, "match" for a player who signed in but the chain does not know yet. Absent when they can. */
  need?: "signin" | "match";
  /** The player themselves, for the ranking of friends; null for a guest. */
  me: FriendView | null;
  friends: FriendView[];
  /** Requests to answer, newest first. */
  received: FriendView[];
  /** Requests sent, waiting for an answer. */
  sent: FriendView[];
  invites: FriendInvite[];
  /** How many friends a player can have. */
  maxFriends: number;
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

// ── Challenges, badges and nuggets ──
// The game server keeps all of it; only the experience reaches the chain,
// with the result of the match that earned it.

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

export interface ChallengesView {
  /** The UTC day of today's challenges, and when the next ones come, in Unix seconds. */
  day: number;
  resetsAt: number;
  daily: DailyChallenge[];
  /** The chest of the day: open once the three are done. */
  chest: { nuggets: number; ready: boolean; opened: boolean };
  /** Days in a row with a challenge done; whether today counts yet; the nuggets of every 7th day. */
  streak: { days: number; today: boolean; prize: number };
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

/** An item of the shop: a skin, an emote, a collection, the Founder pack, No ads (a perk), or a decoration bought with nuggets. */
export interface ShopItem {
  id: string;
  name: string;
  kind: "skin" | "emote" | "set" | "pack" | "perk" | "decor";
  category?: SkinCategory;
  /** A decoration: the slot it is worn in, and its look there (see Decorations). */
  slot?: DecorSlot;
  look?: string;
  /** The theme of a skin, or of the skins of a collection. */
  theme?: string;
  /** What a collection or a pack gives. */
  contents?: string[];
  what: string;
  owned: boolean;
  /** Premium: its price for this player, in diamonds (a collection costs only what is missing). */
  diamonds?: number;
  /** Bought with nuggets instead: its price today, lower when it is the deal of the day. */
  nuggets?: number;
  /** The deal of the day: the price before the deal. */
  fullNuggets?: number;
  /** A seasonal item: on sale until then (unix seconds); kept by those who have it. */
  until?: number;
  forSale: boolean;
}

/**
 * The Trader's stall: four nugget items a day, the same for everyone,
 * picked by the UTC date like the challenges; the first is the deal of the
 * day, at a lower price. A new stall at midnight UTC.
 */
export interface TraderView {
  /** Today's four items, by id; the deal first. */
  picks: string[];
  deal: string;
  /** How much the deal takes off, in percent. */
  dealOff: number;
  /** When the stall changes (unix seconds): the next midnight UTC. */
  endsAt: number;
}

/**
 * A pack of diamonds, the premium currency: the bigger, the more
 * diamonds per dollar. Bought in GNOT with a wallet, or on the payment page.
 */
export interface DiamondPack {
  id: string;
  name: string;
  diamonds: number;
  /** Its price in US cents, and in ugnot at the shop's rate (0 until the chain is read). */
  cents: number;
  ugnot: number;
  /** How many more diamonds per dollar than the smallest pack, in percent. */
  bonus: number;
  forSale: boolean;
}

/** The shop as one player sees it. */
export interface ShopView {
  items: ShopItem[];
  /** The item worn in each category; "" for the base look. */
  wearing: Record<SkinCategory, string>;
  /** The decoration worn in each slot, by item id; "" for the base look. */
  decorations: Record<DecorSlot, string>;
  trader: TraderView;
  nuggets: number;
  /** The player's diamonds, read on chain (0 while it does not answer), and the packs that sell them. */
  diamonds: number;
  packs: DiamondPack[];
  /** Where wallets buy: the shop realm, and the price of one dollar in ugnot. */
  shopPath: string;
  rate: number;
  /** Test mode: diamonds come free from the demo payment page. */
  demo: boolean;
  /** False when the chain could not be read: premium prices and purchases wait. */
  chain: boolean;
}

/**
 * The numbers of the How to play cards, read from the server's rules
 * (GET /help) so that the page never says what the rules no longer do.
 */
export interface HelpFacts {
  /** The lengths a new match may have, in seconds. */
  lengths: number[];
  tapsPerSecond: number;
  maxHeroes: number;
  /** The counts of a building at which it mines twice as much. */
  milestones: number[];
  /**
   * The Burrow, the Prospector, the Mine Shaft and the Crystal Forge: the first one's price at the
   * reference (5 minutes), its price in each length of `lengths`, and what one mines a second,
   * in milli-gems.
   */
  buildings: Array<{ building: Building; cost: number; costs: number[]; rate: number }>;
  trollsPerMatch: number;
}

/** The premium item that removes the ad break. */
export const noAdsItem = "no-ads";

/**
 * The ad break for one player: which ads the server plays ("off":
 * none; "demo": a 5-second placeholder during the test, standing in for the
 * ad network's video), and whether the player owns No ads.
 */
export interface AdsView {
  mode: "off" | "demo";
  noAds: boolean;
}

// One match of King of the Mine, played on the server:
// lobby, start, actions, resolution of the attacks in arrival order,
// settlement, and the view the app and the bots read. Ported from the Gno
// realm clickerwars/v1 when the matches left the chain; only the result of a
// match goes to the chain now (results.ts).
//
// A match is plain data (MatchState), so it can be copied, saved and read
// back. Production is never written continuously: it is integrated on demand,
// from a seat's last update to the time of the next action or read.

import {
  AttackKind,
  Boost,
  Building,
  Craft,
  Fork,
  Format,
  Goal,
  Hero,
  AnyRace,
  LevelFlags,
  Length,
  ModMaxBP,
  ModMinBP,
  NoChase,
  NoGoal,
  NoTap,
  OpenHeroes,
  OpenInstinct,
  OpenPickaxe,
  Race,
  Upgrade,
  emotes as emoteTexts,
  premiumEmotes,
  type EmoteEntry,
  type HeroView,
  type IncomingAttack,
  type IntrusionView,
  type LevelDef,
  type LevelRules,
  type MatchCampaign,
  type LogEntry,
  type MatchView,
  type OpenMatch,
  type SeatView,
  type Skins,
  type Decorations,
  type Status,
  type SummaryPlayer,
} from "@clickerwars/core";
import { createHash } from "node:crypto";
import * as R from "./rules.ts";

/** What every player owns when a match starts, in MG. */
export const StartingStock = 100 * R.MG;

// The cooldowns of a seat, by action. Slots 2 and 5 held Hide and the masked
// attacks until 30 November; they stay free so that saved seats keep their places.
const ACTION_RATS = 0;
const ACTION_RAID = 1;
const ACTION_CAVEIN = 3;
const ACTION_SEND = 4;
const ACTION_INTERCEPT = 6;
const ACTION_TRAP = 7;
const ACTION_QUAKE = 8;
const ACTION_DECOY = 9;
const attackAction: Partial<Record<number, number>> = {
  [AttackKind.Rats]: ACTION_RATS,
  [AttackKind.Raid]: ACTION_RAID,
  [AttackKind.CaveIn]: ACTION_CAVEIN,
  [AttackKind.Trap]: ACTION_TRAP,
  [AttackKind.Quake]: ACTION_QUAKE,
};
const maxLog = 20;

/** A move the rules refuse; its message is shown to the player. */
export class GameError extends Error {}

const fail = (message: string): never => {
  throw new GameError(message);
};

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
  lastUpdate: number; // 0 until the first update after the start
  produced: number; // MG produced during the match (tie-break)
  buildings: number[];
  effects: R.Effect[];
  cooldowns: number[]; // time each action (rats, raid, -, cave-in, send, -, intercept) is available again
  raidShieldUntil: number;
  inFlight: number;
  surrendered: boolean;
  upgrades: number[];
  mineBank: number; // ms of clicking in hand at minedAt
  minedAt: number;
  /**
   * What the clicking in hand is worth, in MG: each second at what a tap was
   * worth when it came into the bank (accrue). Absent in matches saved
   * before 2 December.
   */
  mineValue?: number;
  heroes: number[]; // level of each hero, 0 if not hired
  heroRank: number[]; // hiring order, 1 to 3 (it priced the levels until 2 December)
  heroReadyAt: number[];
  heroUntil: number[];
  wallwalk: boolean;
  /** The level needed to hire each hero, 0 when unlocked; absent in matches saved before levels. */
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
  /** The workshop's crafts bought, by Craft: 1 once bought; absent in matches saved before 4 December. */
  crafts?: number[];
  /** By Boost: until when it works, and when it can be used again; absent in matches saved before 4 December. */
  boostUntil?: number[];
  boostReadyAt?: number[];
}

/**
 * What the match counts for each player, for the challenges. Gems are in milli-gems. A count changes nothing in the
 * match: the challenges read it once the match is settled.
 */
export enum Stat {
  /** Gems mined by tapping the crystal. */
  HandMined,
  /** Gems stolen with raids, and diverted by Rats while they ran. */
  Stolen,
  /** Cave-ins that hit a mine. */
  CaveIns,
  /** Intruders the player chased out of their mine: rats, thieves and rocks, by tapping or with a Hunt. */
  Chased,
  /** Convoys intercepted, with gems taken. */
  Intercepts,
  /** Gems that reached a teammate, sent or by convoy. */
  Sent,
  /** What attacks, interceptions and trolls took: gems, or for Rats and cave-ins the production per second. Read as "lost something". */
  Lost,
  /** Gems that thieves carried over the bridge from the player's mine. */
  RaidLost,
}
export const numStats = 8;

function count(s: SeatState | undefined, stat: Stat, n: number) {
  if (!s || n <= 0) return;
  s.tally ??= new Array<number>(numStats).fill(0);
  s.tally[stat] = (s.tally[stat] ?? 0) + n;
}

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
  forfeitTeam: number;
  seats: SeatState[];
  events: EventState[]; // attacks in flight, sorted by (arrive, id)
  /** The attacks that landed, as intruders in a mine, until a while after they are gone. */
  intrusions?: IntrusionState[];
  /** The last second the Guard posts tapped. */
  guardTick?: number;
  nextEventId: number;
  log: LogEntry[];
  summary: SummaryPlayer[] | null;
  /** The tunnel trolls; absent in matches made before them. */
  trolls?: TrollState[];
  /** What the players said, the last ones. */
  emotes?: EmoteEntry[];
  /** The moves applied, one line each (games.ts), and after the settlement their sha256. */
  journal?: string[];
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
  /** The level's rules and second goal; absent in matches saved before 5 December. */
  rules?: LevelRules;
  goal2?: Goal;
  target2?: number;
  result?: { cleared: boolean; stars: number; hoard: number; value: number; value2?: number; first?: boolean; nuggets?: number; title?: string; next?: number; best?: number };
}

/**
 * An attack that landed in a mine: its intruders,
 * which the mine's player chases by tapping, until they leave on their own.
 * Rats eat production and give it to the attacker, thieves carry part of
 * the stock to the bridge, rocks stop a building.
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
  /** What each takes: a rat, production per second; a thief, the gems it carries; a rock, 0. */
  share: number[];
  /** A cave-in: the building it stopped, and the production it took. */
  building?: number;
  loss?: number;
  /** What the thieves who reached the bridge carried away. */
  escaped?: number;
  /** A trap: its setting. */
  setting?: number;
  /** When it was over, every intruder chased or gone; 0 before. */
  overAt: number;
}

/** A tunnel troll: it comes out `offset` seconds after the start, for `duration` seconds. */
export interface TrollState {
  offset: number;
  duration: number;
  /** Health left; -1 before it comes out. */
  hp: number;
  maxHp: number;
  chest: number;
  damage: number[];
  over: boolean;
}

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

function newSeat(j: Joiner, team: number, stock = StartingStock): SeatState {
  return {
    address: j.address,
    playerId: j.playerId,
    ...(j.chainId !== undefined ? { chainId: j.chainId } : {}),
    name: j.name,
    team,
    race: j.race,
    bot: j.bot,
    stock,
    lastUpdate: 0,
    produced: 0,
    buildings: [0, 0, 0, 0, 0, 0, 0],
    effects: [],
    cooldowns: [0, 0, 0, 0, 0],
    raidShieldUntil: 0,
    inFlight: 0,
    surrendered: false,
    upgrades: [0, 0],
    mineBank: 0,
    minedAt: 0,
    mineValue: 0,
    heroes: [0, 0, 0, 0, 0, 0],
    heroRank: [0, 0, 0, 0, 0, 0],
    heroReadyAt: [0, 0, 0, 0, 0, 0],
    heroUntil: [0, 0, 0, 0, 0, 0],
    wallwalk: false,
    heroLocks: j.heroLocks ?? [0, 0, 0, 0, 0, 0],
    crafts: [0, 0, 0, 0],
    boostUntil: [0, 0, 0],
    boostReadyAt: [0, 0, 0],
    ...(j.skins ? { skins: j.skins } : {}),
    ...(j.decorations && Object.keys(j.decorations).length ? { decorations: j.decorations } : {}),
    ...(j.emotesOwned?.length ? { emotesOwned: j.emotesOwned } : {}),
  };
}

function checkRace(race: number): Race {
  if (!Number.isInteger(race) || race < 0 || race >= R.NumRaces) fail("unknown race");
  return race as Race;
}

export function newMatch(id: number, format: Format, length: Length, t: number, creator: Joiner): MatchState {
  if (format !== Format.Duel && format !== Format.Teams) fail("unknown format");
  if (length !== Length.Short && length !== Length.Medium && length !== Length.Long) fail("unknown length");
  checkRace(creator.race);
  return {
    id,
    format,
    length,
    createdAt: t,
    lobbyDeadline: t + R.timingsFor(length).lobby,
    startAt: 0,
    ranked: false,
    cancelled: false,
    settled: false,
    winner: -1,
    endedAt: 0,
    forfeitTeam: -1,
    seats: [newSeat(creator, 0)],
    events: [],
    nextEventId: 0,
    log: [],
    summary: null,
    trolls: R.trollOffsets(length).map((offset) => ({ offset, duration: R.trollDuration(length), hp: -1, maxHp: 0, chest: 0, damage: [], over: false })),
  };
}

/**
 * A story level against a bot: a 1v1 that the bot joins, with the
 * level's length, starting stock, trolls and rules. Its timings (travel,
 * effects) are those of the story pace (R.StoryPace): a 4-minute match of
 * before 2 December, the timings its levels were tuned with.
 */
export function newLevelMatch(id: number, t: number, creator: Joiner, def: LevelDef): MatchState {
  if (!Number.isInteger(def.seconds) || def.seconds < 60 || def.seconds > 900) fail("a level lasts 60 to 900 seconds");
  const rules = levelRules(def);
  if (rules.you !== AnyRace && creator.race !== rules.you) fail("this level is played with another race");
  const m = newMatch(id, Format.Duel, Length.Short, t, creator);
  m.seconds = def.seconds;
  m.startStock = def.stock;
  m.seats[0]!.stock = def.stock;
  const mods = { tapBP: rules.tapBP, buildBP: rules.buildBP, prodBP: rules.prodBP };
  if (mods.tapBP !== R.BP || mods.buildBP !== R.BP || mods.prodBP !== R.BP) m.seats[0]!.mods = mods;
  const duration = R.trollDuration(R.StoryPace);
  m.trolls = [Math.floor(def.seconds / 4), Math.floor((3 * def.seconds) / 4)]
    .slice(0, Math.max(0, Math.min(2, def.trolls)))
    .map((offset) => ({ offset, duration, hp: -1, maxHp: 0, chest: 0, damage: [], over: false }));
  const second = def.goal2 !== undefined && def.goal2 !== NoGoal ? { goal2: def.goal2, target2: def.target2 } : {};
  m.level = { n: def.n, name: def.name, open: def.open, attacks: def.attacks, botAttacks: def.botAttacks, goal: def.goal, target: def.target, stars: [...def.stars], rules, ...second };
  return m;
}

/**
 * A level's rules, neutral where the definition leaves them out (a
 * chain that predates them); refuses multipliers out of bounds, unknown
 * flags or races, as the campaign realm does.
 */
function levelRules(def: LevelDef): LevelRules {
  const bp = (v: number | undefined) => {
    const x = v ?? R.BP;
    if (!Number.isInteger(x) || x < ModMinBP || x > ModMaxBP) fail(`a level's multiplier is ${ModMinBP} to ${ModMaxBP}`);
    return x;
  };
  const you = def.you ?? AnyRace;
  if (!Number.isInteger(you) || you < AnyRace || you > Race.Sprite) fail("unknown race");
  const flags = def.flags ?? 0;
  if (!Number.isInteger(flags) || flags < 0 || (flags & ~LevelFlags) !== 0) fail("unknown level flags");
  const botStock = def.botStock ?? def.stock;
  if (!Number.isInteger(botStock) || botStock < 0) fail("a starting stock is 0 or more");
  return { you, tapBP: bp(def.tapBP), buildBP: bp(def.buildBP), prodBP: bp(def.prodBP), botProdBP: bp(def.botProdBP), botStock, flags };
}

// ── Time and status ──

/** The pace of the match's timings: its length, or the story pace in a story level (R.StoryPace). */
const pace = (m: MatchState) => (m.level ? R.StoryPace : m.length);
const timings = (m: MatchState) => R.timingsFor(pace(m));
/** How long the match lasts, in seconds: a story level's own length, or the format's. */
const lengthOf = (m: MatchState) => m.seconds ?? R.secondsOf(m.length);
export const full = (m: MatchState) => m.seats.length === R.seatsOf(m.format);
export const start = (m: MatchState) => m.startAt;

export function end(m: MatchState): number {
  if (m.endedAt !== 0) return m.endedAt;
  return m.startAt === 0 ? 0 : m.startAt + lengthOf(m);
}

/** When the match may be settled: MineGrace seconds after the end, so the last gems mined by hand can still be saved. */
export const settleableAt = (m: MatchState) => end(m) + R.MineGrace;

export function status(m: MatchState, t: number): Status {
  if (m.settled) return "settled";
  if (m.cancelled) return "cancelled";
  if (!full(m)) return t < m.lobbyDeadline ? "lobby" : "cancelled";
  if (m.endedAt !== 0) return "ended";
  if (t < m.startAt) return "starting";
  if (t < m.startAt + lengthOf(m)) return "running";
  return "ended";
}

export function seatOf(m: MatchState, address: string): SeatState | null {
  return m.seats.find((s) => s.address === address) ?? null;
}

function callerSeat(m: MatchState, address: string): SeatState {
  return seatOf(m, address) ?? fail("you do not play in this match");
}

const indexOf = (m: MatchState, s: SeatState) => m.seats.indexOf(s);
const teamSize = (m: MatchState, team: number) => m.seats.filter((s) => s.team === team).length;

/** Races are secret until the lobby is full. */
const racePublic = (m: MatchState) => full(m);

function record(m: MatchState, at: number, what: LogEntry["what"], from: number, to: number, amount: number) {
  const by = m.seats[from], victim = m.seats[to];
  switch (what) {
    case "rats":
      // amount is the production diverted per second: update() counts the gems as they flow.
      count(victim, Stat.Lost, amount);
      break;
    case "raid_escaped":
      // What the thieves carried over the bridge; the ones chased dropped their sacks.
      count(by, Stat.Stolen, amount);
      count(victim, Stat.Lost, amount);
      break;
    case "cave_in":
      count(by, Stat.CaveIns, 1);
      count(victim, Stat.Lost, amount);
      break;
    case "trap":
      count(victim, Stat.Lost, amount);
      break;
    case "intercept":
      count(by, Stat.Intercepts, 1);
      count(victim, Stat.Lost, amount);
      break;
    case "send":
    case "convoy":
      count(by, Stat.Sent, amount);
      break;
    case "troll_pillage":
      count(victim, Stat.Lost, amount);
      break;
  }
  m.log.push({ at, what, from, to, amount });
  if (m.log.length > maxLog) m.log = m.log.slice(m.log.length - maxLog);
}

// ── Lobby ──

/** Seats a player; team 0, 1, or -1 for the first team with a free seat. When the lobby fills, the countdown starts. */
export function join(m: MatchState, j: Joiner, team: number, t: number) {
  if (status(m, t) !== "lobby") fail("this match is not open");
  checkRace(j.race);
  if (seatOf(m, j.address)) fail("already in this match");
  const perTeam = R.seatsOf(m.format) / 2;
  if (m.invite) {
    const invited = j.chainId !== undefined && m.invite.to.includes(j.chainId) && !m.invite.declined.includes(j.chainId);
    if (j.bot ? invitesPending(m) > 0 : !invited) fail(j.bot ? "this match waits for the friends invited" : "this match is only for the friends invited");
    if (invited && team === -1) team = m.invite.team;
  }
  if (team === -1) team = teamSize(m, 0) >= perTeam ? 1 : 0;
  if (team !== 0 && team !== 1) fail("team is 0, 1 or -1");
  if (teamSize(m, team) >= perTeam) fail("this team is full");
  if (m.level && !j.bot) fail("a story level is played alone, against a bot");
  const rules = m.level?.rules;
  const seat = newSeat(j, team, rules ? rules.botStock : (m.startStock ?? StartingStock));
  if (rules && rules.botProdBP !== R.BP) seat.mods = { ...R.noMods, prodBP: rules.botProdBP };
  m.seats.push(seat);
  if (full(m)) m.startAt = t + timings(m).countdown;
}

/** The friends invited to a match who have neither come nor said no. */
export function invitesPending(m: MatchState): number {
  if (!m.invite) return 0;
  const seated = new Set(m.seats.map((s) => s.chainId));
  return m.invite.to.filter((id) => !seated.has(id) && !m.invite!.declined.includes(id)).length;
}

/** A friend says no to an invite: their seat may go to a bot. */
export function declineInvite(m: MatchState, chainId: number, t: number) {
  const inv = m.invite;
  if (!inv || status(m, t) !== "lobby" || !inv.to.includes(chainId)) return fail("no invite to this match");
  if (m.seats.some((s) => s.chainId === chainId)) fail("you are already in this match");
  if (!inv.declined.includes(chainId)) inv.declined.push(chainId);
}

/** Changes a player's race while the lobby is open. */
export function changeRace(m: MatchState, address: string, race: number, t: number) {
  if (status(m, t) !== "lobby") fail("races are locked once the lobby is full");
  callerSeat(m, address).race = checkRace(race);
}

/** Removes a player from a lobby. An empty lobby is cancelled. */
export function leave(m: MatchState, address: string, t: number) {
  if (status(m, t) !== "lobby") fail("this match is not open");
  const s = callerSeat(m, address);
  m.seats.splice(indexOf(m, s), 1);
  if (m.seats.length === 0) m.cancelled = true;
}

// ── Resolution ──

function producedBy(m: MatchState, s: SeatState, t: number): { amount: number; from: number; until: number } {
  const st = start(m);
  if (st === 0) return { amount: 0, from: s.lastUpdate, until: s.lastUpdate };
  const e = end(m);
  if (t > e) t = e;
  const last = Math.max(s.lastUpdate, st);
  if (t <= last) return { amount: 0, from: last, until: last };
  return { amount: R.produced(baseRateOf(s), s.effects, last, t), from: last, until: t };
}

/**
 * Fills seat s's bank of taps up to t: it holds MineWindow seconds of
 * clicking at most, and keeps what they are worth, each second at what a tap
 * was worth then (2 December, after the review of 1 December). Taps kept for
 * later are not paid at a better price: a Pickaxe bought, a path taken or
 * the Final Rush counts only for the taps that come after it.
 */
function accrue(m: MatchState, s: SeatState, t: number) {
  const st = start(m);
  if (st === 0 || t <= st) return;
  const e = end(m);
  if (t > e) t = e;
  if (s.minedAt < st) {
    s.mineBank = 0;
    s.mineValue = 0;
    s.minedAt = st;
  }
  // A seat saved before 2 December: its bank at the price of now.
  s.mineValue ??= R.tapsWorth(s.mineBank, clickGain(m, s, s.minedAt));
  if (t <= s.minedAt) return;
  // Each second at what a tap was worth then: cut where that changes (the Final Rush, Gem Fever).
  const fever = boostUntil(s, Boost.GemFever);
  const cuts = [e - R.FinalRushSeconds, fever - R.boostLasts(Boost.GemFever), fever].filter((c) => s.minedAt < c && c < t);
  cuts.sort((a, b) => a - b);
  let from = s.minedAt;
  for (const to of [...cuts, t]) {
    const ms = Math.min((to - from) * 1000, R.MineWindow * 1000 - s.mineBank);
    if (ms > 0) {
      s.mineValue += R.tapsWorth(ms, clickGain(m, s, from));
      s.mineBank += ms;
    }
    from = to;
  }
  s.minedAt = t;
}

function update(m: MatchState, s: SeatState, t: number) {
  accrue(m, s, t);
  const { amount, from, until } = producedBy(m, s, t);
  s.stock += amount;
  s.produced += amount;
  s.lastUpdate = until;
  // What this seat's Rats diverted over the same time, for the challenges:
  // counted as it flows, so a Hunt or a surrender that cuts them short counts.
  const rats = s.effects.filter(isRatsGain);
  if (rats.length > 0) count(s, Stat.Stolen, R.produced(0, rats, from, until));
  s.effects = s.effects.filter((e) => e.end > until);
}

/**
 * Brings the match up to t: every attack that arrived, every troll that
 * came or went, and every intrusion whose intruders left by t, in time
 * order, then every seat up to t. At the end, the thieves still in a mine
 * drop their sacks: the loot reaches the bridge before the end, or never.
 */
export function resolveUntil(m: MatchState, t: number) {
  const e0 = end(m);
  if (e0 !== 0 && t > e0) t = e0;
  for (;;) {
    const arrive = m.events[0]?.arrive ?? Infinity;
    const troll = nextTroll(m);
    const out = nextLeave(m);
    const guard = nextGuardTick(m);
    const first = Math.min(arrive, troll.at, out?.until ?? Infinity, guard);
    if (first > t) break;
    // At the same second: intruders leave, then Guard posts tap, then a troll moves, then attacks land.
    if (out && out.until === first) {
      goOut(m, out);
      continue;
    }
    if (guard === first) {
      guardTick(m, first);
      continue;
    }
    if (troll.at <= arrive) {
      trollTurn(m, troll.troll!, troll.at);
      continue;
    }
    const e = m.events.shift()!;
    update(m, m.seats[e.from]!, e.arrive);
    update(m, m.seats[e.to]!, e.arrive);
    apply(m, e);
  }
  for (const s of m.seats) update(m, s, t);
  if (e0 !== 0 && t >= e0) {
    for (const x of m.intrusions ?? []) {
      if (x.overAt !== 0) continue;
      if (x.kind === AttackKind.Raid) x.health.forEach((h, i) => h > 0 && (m.seats[x.to]!.stock += x.share[i]!));
      x.overAt = e0;
    }
  }
  // The last intrusions over stay: the app shows what each did, and a bot judges how well its target chases.
  const over = (m.intrusions ?? []).filter((x) => x.overAt !== 0);
  if (over.length > keepIntrusions) {
    const drop = new Set(over.slice(0, over.length - keepIntrusions));
    m.intrusions = m.intrusions!.filter((x) => !drop.has(x));
  }
}

/** How many intrusions over a match keeps, the latest ones. */
const keepIntrusions = 30;

/** The next second Guard posts tap: one after the last tap, or after an intrusion lands in a guarded mine. */
function nextGuardTick(m: MatchState): number {
  let best = Infinity;
  for (const x of m.intrusions ?? []) {
    if (x.overAt !== 0 || (m.seats[x.to]!.buildings[Building.GuardPost] ?? 0) === 0 || !x.health.some((h) => h > 0)) continue;
    const at = Math.max(m.guardTick ?? 0, x.landed) + 1;
    if (at < x.until && at < best) best = at;
  }
  return best;
}

/** Each Guard post taps the most urgent intruder in its mine once. */
function guardTick(m: MatchState, t: number) {
  for (const s of m.seats) update(m, s, t);
  m.guardTick = t;
  m.seats.forEach((s, seat) => {
    for (let n = s.buildings[Building.GuardPost] ?? 0; n > 0; n--) {
      const prey = mostUrgent(m, seat, t);
      if (!prey) return;
      prey.x.health[prey.i] = Math.max(0, prey.x.health[prey.i]! - R.guardTapBP);
      if (prey.x.health[prey.i] === 0) chaseOut(m, prey.x, prey.i, t);
    }
  });
}

/** The intruder to chase first in seat `seat`'s mine: the thief nearest the bridge, the strongest trap, a rat, then a rock. */
function mostUrgent(m: MatchState, seat: number, t: number): { x: IntrusionState; i: number } | null {
  // Thieves, then traps and tremors (the Quake's), rats and rocks: the order of the app's Chase button.
  const rank = (x: IntrusionState) => (x.kind === AttackKind.Raid ? 0 : x.kind === AttackKind.Trap || x.kind === AttackKind.Quake ? 1 : x.kind === AttackKind.Rats ? 2 : 3);
  const list = (m.intrusions ?? [])
    .filter((x) => x.to === seat && x.overAt === 0 && t < x.until)
    .sort((a, b) => rank(a) - rank(b) || (a.kind === AttackKind.Trap ? b.share[0]! - a.share[0]! : a.until - b.until));
  for (const x of list) {
    const i = x.health.findIndex((h) => h > 0);
    if (i >= 0) return { x, i };
  }
  return null;
}

/** The intrusion whose intruders leave first, if any is still on. */
function nextLeave(m: MatchState): IntrusionState | null {
  let best: IntrusionState | null = null;
  for (const x of m.intrusions ?? []) if (x.overAt === 0 && (!best || x.until < best.until)) best = x;
  return best;
}

/** The intruders still in a mine leave: the thieves' sacks go over the bridge to the attacker. */
function goOut(m: MatchState, x: IntrusionState) {
  const t = x.until;
  for (const s of m.seats) update(m, s, t);
  x.overAt = t;
  if (x.kind !== AttackKind.Raid) return;
  let away = 0;
  x.health.forEach((h, i) => h > 0 && (away += x.share[i]!));
  x.escaped = away;
  if (away === 0) return;
  count(m.seats[x.to], Stat.RaidLost, away);
  m.seats[x.from]!.stock += away;
  record(m, t, "raid_escaped", x.from, x.to, away);
}

/** The next time a troll comes out or leaves. */
function nextTroll(m: MatchState): { at: number; troll: TrollState | null } {
  const st = start(m);
  let best: { at: number; troll: TrollState | null } = { at: Infinity, troll: null };
  if (st === 0) return best;
  for (const tr of m.trolls ?? []) {
    if (tr.over) continue;
    const at = st + tr.offset + (tr.hp < 0 ? 0 : tr.duration);
    if (at < best.at) best = { at, troll: tr };
  }
  return best;
}

/**
 * A troll comes out: its health and its chest are set by the players of the
 * match then. Or it leaves, still standing: it takes its share from the
 * players who hit it least.
 */
function trollTurn(m: MatchState, tr: TrollState, t: number) {
  for (const s of m.seats) update(m, s, t);
  if (tr.hp < 0) {
    const total = m.seats.reduce((sum, s) => sum + rate(m, s, t), 0);
    tr.maxHp = tr.hp = R.trollHp(m.seats.length);
    tr.chest = R.trollChest(total);
    tr.damage = m.seats.map(() => 0);
    record(m, t, "troll_up", -1, -1, tr.chest);
    return;
  }
  tr.over = true;
  const standing = m.seats.map((s, i) => ({ s, i })).filter(({ s }) => !s.surrendered);
  const least = Math.min(...standing.map(({ i }) => tr.damage[i] ?? 0));
  for (const { s, i } of standing) {
    if ((tr.damage[i] ?? 0) !== least) continue;
    const loot = R.trollLoot(s.stock, protectionOf(s));
    s.stock -= loot;
    record(m, t, "troll_pillage", -1, i, loot);
  }
}

/** Resolves an attack at its arrival. A target whose Return to Sender is open sends it back, once. */
function apply(m: MatchState, e: EventState) {
  const from = m.seats[e.from]!, to = m.seats[e.to]!;
  const t = e.arrive;
  if (e.kind === AttackKind.Convoy) {
    // A fake convoy shows what it was at the end of its way: nothing.
    if (e.decoy) return record(m, t, "decoy", e.from, e.to, e.cost);
    to.stock += e.cost;
    record(m, t, "convoy", e.from, e.to, e.cost);
    return;
  }
  from.inFlight--;
  if (e.kind === AttackKind.Intercept) {
    const convoy = m.events.find((x) => x.id === e.convoy && x.kind === AttackKind.Convoy);
    if (!convoy) return record(m, t, "intercept_missed", e.from, e.to, 0);
    if (convoy.decoy) return record(m, t, "intercept_decoy", e.from, e.to, 0);
    const stolen = R.applyBP(convoy.cost, R.interceptShareBP);
    convoy.cost -= stolen;
    from.stock += stolen;
    return record(m, t, "intercept", e.from, e.to, stolen);
  }
  if (t < to.heroUntil[Hero.Sentinel]!) {
    to.heroUntil[Hero.Sentinel] = 0;
    record(m, t, "returned", e.from, e.to, 0);
    land(m, e, e.from, e.to);
    return;
  }
  // The Crystal Shield: what lands while it works bounces off, and its sender's gems are lost.
  if (boostOn(to, Boost.CrystalShield, t)) {
    record(m, t, "shielded", e.from, e.to, 0);
    return;
  }
  land(m, e, e.to, e.from);
}

/**
 * Applies attack e to the seat `victim`, for the benefit of `winner`: the
 * sender, or the Sentinel who sent it back. It lands as intruders:
 * rats that each eat a share of the production, thieves who each carry a
 * share of the loot to the bridge, rocks that stop a building until the
 * last one is chased.
 */
function land(m: MatchState, e: EventState, victim: number, winner: number) {
  const v = m.seats[victim]!, w = m.seats[winner]!, sender = m.seats[e.from]!;
  const t = e.arrive;
  const n = R.intruderSpec(e.kind).count;
  if (e.kind === AttackKind.Trap) {
    // A trap cuts the target's mining while it stays; it brings its sender nothing.
    const k = R.trapSetting(e.setting ?? 0, pace(m));
    const cut = R.applyBP(rate(m, v, t), k.cutBP);
    record(m, t, "trap", winner, victim, cut);
    if (cut <= 0) return;
    const until = t + k.lasts;
    v.effects.push({ start: t, end: until, delta: -cut, source: e.id, intruder: 0 });
    intrude(m, e, victim, winner, until, [cut], undefined, k.tapsBP);
    return;
  }
  if (e.kind === AttackKind.Quake) {
    // Tremors cut half of what the buildings mine, frozen as they land; they bring their sender nothing.
    const cut = R.applyBP(buildingsRateOf(v), R.quakeCutBP);
    record(m, t, "quake", winner, victim, cut);
    if (cut <= 0) return;
    const until = t + R.quakeLasts(pace(m));
    const share = R.split(cut, n);
    share.forEach((d, i) => {
      if (d > 0) v.effects.push({ start: t, end: until, delta: -d, source: e.id, intruder: i });
    });
    intrude(m, e, victim, winner, until, share);
    return;
  }
  if (e.kind === AttackKind.Rats) {
    const x = R.ratsDiversion(rate(m, v, t), sender.heroes);
    record(m, t, "rats", winner, victim, x);
    if (x <= 0) return;
    const until = t + timings(m).ratsDuration;
    const share = R.split(x, n);
    share.forEach((d, i) => {
      if (d === 0) return;
      v.effects.push({ start: t, end: until, delta: -d, source: e.id, intruder: i });
      w.effects.push({ start: t, end: until, delta: d, source: e.id, intruder: i });
    });
    intrude(m, e, victim, winner, until, share);
    return;
  }
  if (e.kind === AttackKind.CaveIn) {
    const { building, loss } = R.caveIn(v.race, v.buildings, disabled(v, t), v.heroes, pathsOf(v), craftsOf(v), modsOf(v).prodBP);
    if (building < 0) {
      const refund = R.caveInRefund(e.cost);
      w.stock += refund;
      record(m, t, "cave_in_empty", winner, victim, refund);
      return;
    }
    const until = t + timings(m).caveInDuration;
    v.effects.push({ start: t, end: until, delta: -loss, source: e.id, building });
    record(m, t, "cave_in", winner, victim, loss);
    intrude(m, e, victim, winner, until, new Array<number>(n).fill(0), { building, loss });
    return;
  }
  if (t < v.raidShieldUntil) {
    record(m, t, "raid_blocked", winner, victim, 0);
    return;
  }
  const protection = e.wallwalk ? 0 : protectionOf(v);
  const loot = R.raidLoot(v.stock, protection, sender.race, sender.heroes, e.cost);
  record(m, t, "raid", winner, victim, loot);
  if (loot <= 0) return;
  // The thieves take the loot at once; it reaches the attacker only over the bridge.
  v.stock -= loot;
  v.raidShieldUntil = t + timings(m).raidShield;
  intrude(m, e, victim, winner, t + R.thievesRun(pace(m), sender.race, v.heroes), R.split(loot, n));
}

function intrude(m: MatchState, e: EventState, victim: number, winner: number, until: number, share: number[], cave?: { building: number; loss: number }, tapsBP?: number) {
  const health = R.intruderTaps(e.kind, e.cost, clickGain(m, m.seats[victim]!, e.arrive, false, false), tapsBP) * R.BP;
  m.intrusions ??= [];
  m.intrusions.push({
    id: e.id,
    kind: e.kind,
    from: winner,
    to: victim,
    landed: e.arrive,
    until,
    health: share.map(() => health),
    maxHealth: health,
    chasedAt: share.map(() => 0),
    share,
    ...(cave ?? {}),
    ...(e.kind === AttackKind.Trap ? { setting: e.setting ?? 0 } : {}),
    overAt: 0,
  });
}

/**
 * Intruder i of intrusion x leaves at t, chased: a rat stops eating, a thief
 * drops its sack in the mine, and the last rock frees the building.
 */
function chaseOut(m: MatchState, x: IntrusionState, i: number, t: number) {
  const victim = m.seats[x.to]!;
  x.health[i] = 0;
  x.chasedAt[i] = t;
  count(victim, Stat.Chased, 1);
  const last = x.health.every((h) => h === 0);
  if (x.kind === AttackKind.Rats || x.kind === AttackKind.Trap || x.kind === AttackKind.Quake) {
    for (const s of m.seats) for (const e of s.effects) if (e.source === x.id && e.intruder === i && e.end > t) e.end = t;
  } else if (x.kind === AttackKind.Raid) {
    victim.stock += x.share[i]!;
  } else if (last) {
    for (const e of victim.effects) if (e.source === x.id && e.building !== undefined && e.end > t) e.end = t;
  }
  if (last) x.overAt = t;
}

/** The copies of each building that cave-ins disable in seat s's mine at t. */
function disabled(s: SeatState, t: number): number[] {
  const out = new Array<number>(R.NumBuildings).fill(0);
  for (const e of s.effects) if (e.building !== undefined && e.start <= t && t < e.end) out[e.building]!++;
  return out;
}

/** Whether an effect is what Rats bring their owner: a gain from an attack (Overtime and the Automaton have no source). */
const isRatsGain = (e: R.Effect) => e.delta > 0 && e.source !== 0;

/** The rats, thieves, traps and tremors in seat s's mine at t (not the rocks): what a Hunt would chase. */
function huntable(m: MatchState, s: SeatState, t: number): Array<{ x: IntrusionState; i: number }> {
  const me = indexOf(m, s);
  const out: Array<{ x: IntrusionState; i: number }> = [];
  for (const x of m.intrusions ?? []) {
    if (x.to !== me || x.overAt !== 0 || x.kind === AttackKind.CaveIn || t >= x.until) continue;
    x.health.forEach((h, i) => h > 0 && out.push({ x, i }));
  }
  return out;
}

function insertEvent(m: MatchState, e: EventState) {
  m.events.push(e);
  m.events.sort((a, b) => a.arrive - b.arrive || a.id - b.id);
}

/** The paths seat s took. */
const pathsOf = (s: SeatState): R.Paths => s.paths ?? R.noPaths;

/** The workshop's crafts seat s bought. */
const craftsOf = (s: SeatState): R.Crafts => s.crafts ?? R.noCrafts;
const reinforced = (s: SeatState) => (craftsOf(s)[Craft.ReinforcedStrongboxes] ?? 0) > 0;
/** The share of seat s's hoard its Strongboxes keep from raids and the troll. */
const protectionOf = (s: SeatState) => R.strongboxProtection(s.race, s.buildings[Building.Strongbox] ?? 0, reinforced(s));
/** Until when boost b of seat s works, 0 when it does not; and when it began. */
const boostUntil = (s: SeatState, b: Boost) => s.boostUntil?.[b] ?? 0;
const boostOn = (s: SeatState, b: Boost, t: number) => t < boostUntil(s, b) && t >= boostUntil(s, b) - R.boostLasts(b);
/** Whether Gem Fever triples seat s's taps at t. */
const inFever = (s: SeatState, t: number) => boostOn(s, Boost.GemFever, t);

function rate(m: MatchState, s: SeatState, t: number): number {
  return R.rateAt(baseRateOf(s), s.effects, t);
}

/** Seat s's level multipliers, neutral outside a story level. */
const modsOf = (s: SeatState): R.SeatMods => s.mods ?? R.noMods;

/** Seat s's production before effects, its level's multiplier included; with other buildings or paths, to compare. */
function baseRateOf(s: SeatState, buildings = s.buildings, paths = pathsOf(s)): number {
  return R.baseRate(s.race, buildings, s.heroes, paths, craftsOf(s), modsOf(s).prodBP);
}

/** What seat s's buildings produce, the Burrow excluded, its level's multiplier included (with other heroes, to compare). */
function buildingsRateOf(s: SeatState, heroes = s.heroes): number {
  return R.buildingsRate(s.race, s.buildings, heroes, pathsOf(s), craftsOf(s), modsOf(s).prodBP);
}

/** What seat s pays for building b with `owned` of it already, its level's multiplier included: the price shown is the price paid. */
function buildingPriceOf(m: MatchState, s: SeatState, b: number, owned: number, t: number, paths = pathsOf(s)): number {
  const cost = b === Building.GuardPost ? R.guardPostCost(owned, rate(m, s, t)) : R.lengthPrice(pace(m), R.buildingCost(b, owned, s.race, s.heroes, paths));
  return R.modded(cost, modsOf(s).buildBP);
}

/**
 * The mining a tap's Instinct shares: what the buildings mine, less
 * what attacks take from them now (rats, traps, cave-ins). The boosts of the
 * player's own heroes (Overtime, Automaton) and the Burrow do not count:
 * until 2 December the whole production counted, and Overtime or the
 * Automaton raised every tap through the Instinct, which made the economy
 * heroes win 78 to 85 % of the 6-minute duels.
 */
function instinctBase(s: SeatState, t: number): number {
  let r = buildingsRateOf(s);
  for (const e of s.effects) if (e.start <= t && t < e.end && e.delta < 0) r += e.delta;
  return r < 0 ? 0 : r;
}

/**
 * What a tap of seat s mines at t; with `rush`, what lasts a few seconds
 * counts: the Final Rush in the last seconds, Gem Fever while it
 * works. Intruders' health leaves them out, and a story level's
 * multiplier on the crystal: a chase takes the same taps.
 */
function clickGain(m: MatchState, s: SeatState, t: number, rush = true, onCrystal = true): number {
  const inRush = rush && t >= end(m) - R.FinalRushSeconds;
  return R.clickGain(s.race, s.upgrades[Upgrade.Pickaxe]!, s.upgrades[Upgrade.Instinct]!, instinctBase(s, t), pathsOf(s), inRush, rush && inFever(s, t), onCrystal ? modsOf(s).tapBP : R.BP);
}

// ── Actions ──

/** Checks that the match is running, finds the player's seat and brings the match up to t. */
function begin(m: MatchState, address: string, t: number): SeatState {
  if (status(m, t) !== "running") fail("the match is not running");
  const s = callerSeat(m, address);
  resolveUntil(m, t);
  return s;
}

function pay(s: SeatState, cost: number) {
  if (s.stock < cost) fail("not enough gems");
  s.stock -= cost;
}

export function build(m: MatchState, address: string, building: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(building) || building <= Building.Burrow || building >= R.NumBuildings) fail("unknown building");
  assertOpen(m, 1 << building);
  if (building === Building.DeepDrill) assertWorkshop(m);
  const owned = s.buildings[building] ?? 0;
  if (building === Building.GuardPost && owned >= R.MaxGuardPosts) fail(`${R.MaxGuardPosts} Guard posts at most`);
  pay(s, buildingPriceOf(m, s, building, owned, t));
  s.buildings[building] = owned + 1;
}

/**
 * Takes path `path` (1 or 2) at fork `fork`, for the rest of the
 * match: free, once the milestone is reached, and once per fork.
 */
export function choosePath(m: MatchState, address: string, fork: number, path: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(fork) || fork < 0 || fork >= R.NumForks) fail("unknown fork");
  if (path !== 1 && path !== 2) fail("unknown path");
  if (!R.forkReached(fork, s.buildings, s.upgrades)) fail("reach the milestone first");
  const paths = [...pathsOf(s)];
  if (paths[fork] !== 0) fail("a path was already taken at this milestone");
  paths[fork] = path;
  s.paths = paths;
}

/**
 * Credits the gems the player mined by hand, in MG, and returns what was
 * credited: at most what clicking 3 times per second for the clicking time
 * in their bank mines. The last save may come up to MineGrace seconds after
 * the end; it credits clicking until the end, not after.
 */
export function mine(m: MatchState, address: string, gems: number, t: number): number {
  const st = status(m, t);
  if (!(st === "running" || (st === "ended" && t < settleableAt(m) && !m.settled))) fail("the match is not running");
  const s = callerSeat(m, address);
  if (closedByLevel(m, s, NoTap)) fail("tapping the crystal is not open in this level");
  resolveUntil(m, t);
  if (!(gems > 0)) fail("mine at least one milli-gem");
  accrue(m, s, Math.min(t, end(m)));
  const { credited, used, spent } = R.mineFromWorth(Math.floor(gems), s.mineBank, s.mineValue ?? 0);
  s.mineBank -= used;
  s.mineValue = (s.mineValue ?? 0) - spent;
  s.stock += credited;
  s.produced += credited;
  count(s, Stat.HandMined, credited);
  return credited;
}

/**
 * Spends `taps` taps at most from seat s's bank, to chase an intruder or hit
 * the troll; returns the taps spent. Their share of the bank's worth goes
 * with them.
 */
function spendTaps(m: MatchState, s: SeatState, at: number, taps: number): number {
  accrue(m, s, at);
  const { credited, used } = R.mineCredit(taps * 1000, 1000, s.mineBank);
  if (used > 0) {
    const worth = s.mineValue ?? 0;
    s.mineValue = worth - Math.ceil((worth * used) / s.mineBank);
    s.mineBank -= used;
  }
  return Math.floor(credited / 1000);
}

/**
 * Chases an intruder out of the player's mine with taps from the same bank
 * as mining, and returns the taps that counted. Each tap takes the
 * player's tap power from the intruder's health; at 0 it is chased. Taps
 * beyond what the intruder needs are not spent.
 */
export function chase(m: MatchState, address: string, attackId: number, intruder: number, hits: number, t: number): number {
  const s = begin(m, address, t);
  if (closedByLevel(m, s, NoChase)) fail("chasing by hand is not open in this level");
  if (!Number.isInteger(intruder) || intruder < 0) fail("unknown intruder");
  if (!(hits > 0)) fail("tap at least once");
  // Taps that come too late (the intruder was just chased, hunted, or left) are not an error: they count for nothing.
  const x = (m.intrusions ?? []).find((i) => i.id === attackId && i.to === indexOf(m, s));
  if (!x || x.overAt !== 0 || t >= x.until || !(x.health[intruder]! > 0)) return 0;
  const power = R.tapPower(s.race, s.heroes);
  const needed = Math.ceil(x.health[intruder]! / power);
  const counted = spendTaps(m, s, t, Math.min(Math.floor(hits), needed));
  x.health[intruder] = Math.max(0, x.health[intruder]! - counted * power);
  if (x.health[intruder] === 0) chaseOut(m, x, intruder, t);
  return counted;
}

/**
 * Hits the troll in the tunnel with taps from the same bank as mining,
 * and returns the hits that counted. When it falls, its chest is shared by
 * the hits of each player.
 */
export function hitTroll(m: MatchState, address: string, hits: number, t: number): number {
  const s = begin(m, address, t);
  const st = start(m);
  const tr = (m.trolls ?? []).find((x) => !x.over && x.hp > 0 && st + x.offset <= t && t < st + x.offset + x.duration);
  if (!tr) fail("there is no troll to hit");
  if (!(hits > 0)) fail("hit at least once");
  const counted = spendTaps(m, s, t, Math.min(Math.floor(hits), tr!.hp));
  const i = indexOf(m, s);
  tr!.damage[i] = (tr!.damage[i] ?? 0) + counted;
  tr!.hp -= counted;
  if (tr!.hp <= 0) {
    tr!.over = true;
    const total = tr!.damage.reduce((a, b) => a + b, 0);
    m.seats.forEach((o, j) => (o.stock += Math.floor((tr!.chest * (tr!.damage[j] ?? 0)) / Math.max(1, total))));
    record(m, t, "troll_down", i, -1, tr!.chest);
  }
  return counted;
}

export function upgrade(m: MatchState, address: string, u: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(u) || u < 0 || u >= R.NumUpgrades) fail("unknown upgrade");
  assertOpen(m, u === Upgrade.Pickaxe ? OpenPickaxe : OpenInstinct);
  pay(s, R.lengthPrice(pace(m), R.upgradeCost(u, s.upgrades[u]!)));
  s.upgrades[u]!++;
}

/** Buys one of the workshop's crafts, once, in a match of 5 minutes and more. */
export function craft(m: MatchState, address: string, c: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(c) || c < 0 || c >= R.NumCrafts) fail("unknown craft");
  assertWorkshop(m);
  const crafts = [...craftsOf(s)];
  if ((crafts[c] ?? 0) > 0) fail("already crafted");
  pay(s, R.lengthPrice(pace(m), R.craftCost(c)));
  crafts[c] = 1;
  s.crafts = crafts;
}

/**
 * Uses one of the workshop's boosts, priced on production like an
 * attack: Gem Fever triples the taps, Overdrive doubles what the buildings
 * mine (frozen when it starts, as Overtime), the Crystal Shield bounces off
 * what lands. Each then recharges.
 */
export function boost(m: MatchState, address: string, b: number, t: number) {
  const s = begin(m, address, t);
  if (!Number.isInteger(b) || b < 0 || b >= R.NumBoosts) fail("unknown boost");
  assertWorkshop(m);
  const readyAt = s.boostReadyAt ?? [0, 0, 0], until = s.boostUntil ?? [0, 0, 0];
  if (t < (readyAt[b] ?? 0)) fail("this boost is recharging");
  const lasts = R.boostLasts(b);
  let extra = 0;
  if (b === Boost.Overdrive) {
    extra = buildingsRateOf(s);
    if (extra === 0) fail("build something for Overdrive to boost");
    if (t < s.heroUntil[Hero.Foreman]!) fail("Overtime already doubles your buildings");
  }
  pay(s, R.boostCost(b, rate(m, s, t)));
  if (extra > 0) s.effects.push({ start: t, end: t + lasts, delta: extra, source: 0 });
  s.boostUntil = until.map((u, i) => (i === b ? t + lasts : u));
  s.boostReadyAt = readyAt.map((r, i) => (i === b ? t + R.boostCooldown(b) : r));
}

/** Sends an attack; a trap with its setting. Everyone sees it on its way: its kind, its target and when it lands. */
export function attack(m: MatchState, address: string, target: number, kind: number, t: number, setting = 0) {
  const s = begin(m, address, t);
  const a = attackAction[kind];
  if (a === undefined) fail("unknown attack kind");
  assertAttack(m, s, kind);
  if (kind === AttackKind.Quake) assertWorkshop(m);
  if (kind === AttackKind.Trap && (!Number.isInteger(setting) || setting < 0 || setting >= R.NumTrapSettings)) fail("unknown trap setting");
  if (t < (s.cooldowns[a!] ?? 0)) fail("this attack is cooling down");
  launch(m, s, target, kind, R.attackCost(kind, s.race, rate(m, s, t)), t, setting);
  s.cooldowns[a!] = t + timings(m).attackCooldown;
}

/**
 * Sends an attack from seat s to the seat `target`, as strong as one that
 * cost `cost` (its loot cap, its intruders). `free` sends it without paying:
 * the Rat Tamer's Pack. A raid carries the Pilferer's Wallwalk when it is
 * armed, and is then free too.
 */
function launch(m: MatchState, s: SeatState, target: number, kind: AttackKind, cost: number, t: number, setting = 0, free = false) {
  if (!Number.isInteger(target) || target < 0 || target >= m.seats.length) fail("unknown target");
  if (m.seats[target]!.team === s.team) fail("attack an opponent");
  if (s.inFlight >= R.MaxInFlight) fail("too many attacks in flight");
  const arrive = t + R.travel(kind, s.race, pace(m));
  if (arrive >= end(m)) fail("the attack would arrive after the end");
  pay(s, free || (kind === AttackKind.Raid && s.wallwalk) ? 0 : cost);
  s.inFlight++;
  m.nextEventId++;
  const e: EventState = { id: m.nextEventId, kind, from: indexOf(m, s), to: target, cost, launched: t, arrive, wallwalk: false };
  if (kind === AttackKind.Trap) e.setting = setting;
  if (kind === AttackKind.Raid && s.wallwalk) {
    e.wallwalk = true;
    s.wallwalk = false;
  }
  insertEvent(m, e);
}

/**
 * Sends gems, in MG, to a teammate at once (the express send of): the
 * fee is destroyed, the teammate receives the rest. Returns what they
 * received. A send cools down.
 */
export function send(m: MatchState, address: string, to: number, gems: number, t: number, convoy = false): number {
  const s = begin(m, address, t);
  if (!Number.isInteger(to) || to < 0 || to >= m.seats.length) fail("unknown teammate");
  const mate = m.seats[to]!;
  if (mate === s || mate.team !== s.team) fail("send only to a teammate");
  if (!Number.isInteger(gems) || gems < R.MG) fail("send 1 gem at least");
  if (t < (s.cooldowns[ACTION_SEND] ?? 0)) fail("sending is cooling down");
  if (convoy) {
    // A convoy: cheaper, but it travels, everyone sees it, and the other team can intercept it.
    const arrive = t + R.travel(AttackKind.Convoy, s.race, pace(m));
    if (arrive >= end(m)) fail("the convoy would arrive after the end");
    pay(s, gems);
    const carried = R.convoyCarries(gems);
    m.nextEventId++;
    insertEvent(m, { id: m.nextEventId, kind: AttackKind.Convoy, from: indexOf(m, s), to, cost: carried, launched: t, arrive, wallwalk: false });
    s.cooldowns[ACTION_SEND] = t + timings(m).sendCooldown;
    return carried;
  }
  pay(s, gems);
  const received = R.sendReceived(gems);
  mate.stock += received;
  s.cooldowns[ACTION_SEND] = t + timings(m).sendCooldown;
  record(m, t, "send", indexOf(m, s), to, received);
  return received;
}

/**
 * Sends an interception at a convoy of the other team. It costs as
 * much as a raid and travels half as long as a convoy: it must leave in
 * time to get there first. It steals half of the convoy.
 */
/**
 * Sends a fake convoy to a teammate: it travels and shows `gems` as a
 * convoy of that much would, at most what the sender holds, but carries
 * nothing. It costs a flat price on production, like an attack, and
 * recharges apart from the sends, so that it can go with a real convoy.
 * Returns the gems it shows.
 */
export function decoy(m: MatchState, address: string, to: number, gems: number, t: number): number {
  const s = begin(m, address, t);
  if (!Number.isInteger(to) || to < 0 || to >= m.seats.length) fail("unknown teammate");
  const mate = m.seats[to]!;
  if (mate === s || mate.team !== s.team) fail("send only to a teammate");
  if (!Number.isInteger(gems) || gems < R.MG) fail("send 1 gem at least");
  if (gems > s.stock) fail("a fake convoy cannot show more than you hold");
  if (t < (s.cooldowns[ACTION_DECOY] ?? 0)) fail("fake convoys are cooling down");
  const arrive = t + R.travel(AttackKind.Convoy, s.race, pace(m));
  if (arrive >= end(m)) fail("the convoy would arrive after the end");
  pay(s, R.decoyCost(rate(m, s, t)));
  const shown = R.convoyCarries(gems);
  m.nextEventId++;
  insertEvent(m, { id: m.nextEventId, kind: AttackKind.Convoy, from: indexOf(m, s), to, cost: shown, launched: t, arrive, wallwalk: false, decoy: true });
  s.cooldowns[ACTION_DECOY] = t + timings(m).sendCooldown;
  return shown;
}

export function intercept(m: MatchState, address: string, convoyId: number, t: number) {
  const s = begin(m, address, t);
  const convoy = m.events.find((x) => x.id === convoyId && x.kind === AttackKind.Convoy);
  if (!convoy) fail("no such convoy on its way");
  if (m.seats[convoy!.to]!.team === s.team) fail("intercept the other team's convoys");
  assertAttack(m, s, AttackKind.Intercept);
  if (t < (s.cooldowns[ACTION_INTERCEPT] ?? 0)) fail("interceptions are cooling down");
  if (s.inFlight >= R.MaxInFlight) fail("too many attacks in flight");
  const arrive = t + R.travel(AttackKind.Intercept, s.race, pace(m));
  if (arrive >= convoy!.arrive) fail("too late to catch this convoy");
  const cost = R.attackCost(AttackKind.Intercept, s.race, rate(m, s, t));
  pay(s, cost);
  s.inFlight++;
  m.nextEventId++;
  insertEvent(m, { id: m.nextEventId, kind: AttackKind.Intercept, from: indexOf(m, s), to: convoy!.to, cost, launched: t, arrive, wallwalk: false, convoy: convoyId });
  s.cooldowns[ACTION_INTERCEPT] = t + timings(m).attackCooldown;
}

function checkHero(hero: number): Hero {
  if (!Number.isInteger(hero) || hero < 0 || hero >= R.NumHeroes) fail("unknown hero");
  return hero as Hero;
}

export function hireHero(m: MatchState, address: string, hero: number, t: number) {
  const s = begin(m, address, t);
  const x = checkHero(hero);
  assertOpen(m, OpenHeroes);
  const need = s.heroLocks?.[x] ?? 0;
  if (need > 0) fail(`reach level ${need} to hire this hero`);
  if (s.heroes[x]! > 0) fail("this hero is already hired");
  const hired = R.heroCount(s.heroes);
  if (hired >= R.MaxHeroes) fail("no room left in the tavern");
  pay(s, R.lengthPrice(pace(m), R.hireCost(hired)));
  s.heroes[x] = 1;
  s.heroRank[x] = hired + 1;
  s.heroReadyAt[x] = t;
}

export function levelUpHero(m: MatchState, address: string, hero: number, t: number) {
  const s = begin(m, address, t);
  const x = checkHero(hero);
  if (s.heroes[x] === 0) fail("hire this hero first");
  if (s.heroes[x]! >= R.MaxHeroLevel) fail("this hero is at the last level");
  pay(s, R.lengthPrice(pace(m), R.heroLevelCost(s.heroes[x]!, x)));
  s.heroes[x]!++;
}

/** Fires the active of a hired hero. It is free; then it recharges. */
export function useHero(m: MatchState, address: string, hero: number, target: number, t: number) {
  const s = begin(m, address, t);
  const x = checkHero(hero);
  const level = s.heroes[x]!;
  if (level === 0) fail("hire this hero first");
  if (t < s.heroReadyAt[x]!) fail("this hero is recharging");
  const d = R.heroDuration(x, level, pace(m));
  switch (x) {
    case Hero.Foreman: {
      const boost = buildingsRateOf(s);
      if (boost === 0) fail("build something for the Foreman to boost");
      // Overtime and the workshop's Overdrive do not add up (5 December): one doubles the buildings at a time.
      if (boostOn(s, Boost.Overdrive, t)) fail("Overdrive already doubles your buildings");
      s.effects.push({ start: t, end: t + d, delta: boost, source: 0 });
      s.heroUntil[x] = t + d;
      break;
    }
    case Hero.Engineer:
      s.effects.push({ start: t, end: t + d, delta: R.AutomatonClicksPerSecond * clickGain(m, s, t), source: 0 });
      s.heroUntil[x] = t + d;
      break;
    case Hero.RatTamer:
      assertAttack(m, s, AttackKind.Rats);
      // As strong as a paid wave since 2 December: free rats at the fewest taps were chased in a moment.
      launch(m, s, target, AttackKind.Rats, R.attackCost(AttackKind.Rats, s.race, rate(m, s, t)), t, 0, true);
      break;
    case Hero.Pilferer:
      if (s.wallwalk) fail("Wallwalk is already armed");
      s.wallwalk = true;
      break;
    case Hero.Sentinel:
      s.heroUntil[x] = t + d;
      break;
    case Hero.FerretBreeder: {
      // The Hunt: the ferrets chase every rat, thief, trap and tremor in the mine at once, without a tap.
      const prey = huntable(m, s, t);
      if (prey.length === 0) fail("there are no rats, thieves, traps or tremors to hunt");
      for (const { x, i } of prey) chaseOut(m, x, i, t);
      record(m, t, "hunt", indexOf(m, s), indexOf(m, s), prey.length);
      break;
    }
  }
  s.heroReadyAt[x] = t + R.heroCooldown(x, level, pace(m));
}

/** Says one of the fixed emotes, or one bought in the shop, at most one every 3 seconds. */
export function emote(m: MatchState, address: string, which: number, t: number) {
  const st = status(m, t);
  if (st === "settled" || st === "cancelled") fail("the match is over");
  const s = callerSeat(m, address);
  if (!Number.isInteger(which) || which < 0 || which >= emoteTexts.length + premiumEmotes.length) fail("unknown emote");
  if (which >= emoteTexts.length && !s.emotesOwned?.includes(which)) fail("get this emote in the shop first");
  const seat = indexOf(m, s);
  m.emotes ??= [];
  if (m.emotes.some((e) => e.seat === seat && t - e.at < 3)) fail("one emote every 3 seconds");
  m.emotes.push({ at: t, seat, emote: which });
  if (m.emotes.length > 10) m.emotes = m.emotes.slice(-10);
}

/** Gives up the match. A team gives up when all its players have: the match ends at once, as a loss for that team. */
export function surrender(m: MatchState, address: string, t: number) {
  const st = status(m, t);
  if (st !== "starting" && st !== "running") fail("nothing to surrender");
  const s = callerSeat(m, address);
  if (s.surrendered) fail("already surrendered");
  resolveUntil(m, t);
  s.surrendered = true;
  record(m, t, "surrender", indexOf(m, s), indexOf(m, s), 0);
  if (m.seats.some((o) => o.team === s.team && !o.surrendered)) return;
  m.endedAt = t;
  m.forfeitTeam = s.team;
}

// ── Story levels ──

/** In a story level, refuses what the level does not open: a building (its bit), an upgrade or the heroes. */
function assertOpen(m: MatchState, bit: number) {
  if (m.level && (m.level.open & bit) === 0) fail("not open in this level");
}

/** Refuses what the workshop sells in a match that does not open it: 3 minutes, or a story level. */
function assertWorkshop(m: MatchState) {
  if (m.level || !R.workshopOpen(m.length)) fail("for matches of 5 minutes and more");
}

/** In a story level, refuses an attack the seat may not send: the player's and the bot's are set apart. */
function assertAttack(m: MatchState, s: SeatState, kind: number) {
  if (!m.level) return;
  const allowed = s.bot ? m.level.botAttacks : m.level.attacks;
  if ((allowed & (1 << kind)) === 0) fail("this attack is not open in this level");
}

/** Whether a story level closes `flag` (NoTap, NoChase) to seat s: the player only, never the bot. */
const closedByLevel = (m: MatchState, s: SeatState, flag: number) => !s.bot && ((m.level?.rules?.flags ?? 0) & flag) !== 0;

/** The player of a story level: the seat that is not the bot. */
const levelPlayer = (m: MatchState) => m.seats.find((s) => !s.bot) ?? m.seats[0]!;

/** How far the player of a story level is towards its goal, in the goal's unit: MG, a count, or 1 for a win. */
const levelValue = (m: MatchState) => goalValue(m, m.level!.goal);

/** How far the player of a story level is towards `goal` (its first or its second). */
function goalValue(m: MatchState, goal: Goal): number {
  const s = levelPlayer(m), i = indexOf(m, s);
  const tally = (k: Stat) => s.tally?.[k] ?? 0;
  switch (goal) {
    case Goal.HandMined:
      return tally(Stat.HandMined);
    case Goal.Prospectors:
      return s.buildings[Building.Prospector] ?? 0;
    case Goal.Chase:
      return tally(Stat.Chased);
    case Goal.RaidLoss:
      return tally(Stat.RaidLost);
    case Goal.Trolls:
      return (m.trolls ?? []).filter((tr) => tr.over && tr.hp <= 0 && (tr.damage[i] ?? 0) > 0).length;
    case Goal.WinWithHero:
      return R.heroCount(s.heroes);
    default:
      return m.settled || m.winner >= 0 ? (m.winner === s.team ? 1 : 0) : 0;
  }
}

/**
 * The result of a story level, at the settlement: cleared when the goal is
 * reached and the hoard is worth at least one star; then a star for each
 * threshold the hoard reaches.
 */
function levelResult(m: MatchState): { cleared: boolean; stars: number; hoard: number; value: number; value2?: number } {
  const lv = m.level!, s = levelPlayer(m);
  const won = m.winner === s.team;
  const value = levelValue(m);
  let goal = goalReached(lv.goal, lv.target, value, won);
  let second = {};
  if (lv.goal2 !== undefined) {
    const value2 = goalValue(m, lv.goal2);
    goal &&= goalReached(lv.goal2, lv.target2 ?? 0, value2, won);
    second = { value2: lv.goal2 === Goal.Win ? (won ? 1 : 0) : value2 };
  }
  const hoard = s.stock;
  const stars = lv.stars.filter((x) => hoard >= x).length;
  const cleared = goal && !s.surrendered && stars >= 1;
  return { cleared, stars: cleared ? stars : 0, hoard, value: lv.goal === Goal.Win ? (won ? 1 : 0) : value, ...second };
}

/** Whether a goal is reached, given its value at the end and the winner: the raids' goal is to lose less than the target, the others to reach it. */
function goalReached(goal: Goal, target: number, value: number, won: boolean): boolean {
  switch (goal) {
    case Goal.Win:
      return won;
    case Goal.RaidLoss:
      return value < target;
    case Goal.WinWithHero:
      return won && value >= 1;
    default:
      return value >= target;
  }
}

/** A story level as the match shows it: its goal and how far the player is. */
function levelView(m: MatchState): MatchCampaign {
  const lv = m.level!;
  return {
    level: lv.n,
    name: lv.name,
    goal: lv.goal,
    target: lv.target,
    botAttacks: lv.botAttacks,
    value: levelValue(m),
    stars: [...lv.stars],
    ...(lv.goal2 !== undefined ? { goal2: lv.goal2, target2: lv.target2 ?? 0, value2: goalValue(m, lv.goal2) } : {}),
    rules: { ...(lv.rules ?? levelRules({ stock: m.startStock ?? StartingStock } as LevelDef)) },
    ...(lv.result ? { result: { ...lv.result } } : {}),
  };
}

// ── Settlement ──

/** Freezes the scores of an ended match and picks the winner. The ratings change on chain, with the result (results.ts). */
export function settle(m: MatchState, t: number) {
  if (m.settled) return;
  if (status(m, t) !== "ended") fail("the match has not ended");
  if (t < settleableAt(m)) fail("the last mined gems may still arrive; settle in a few seconds");
  resolveUntil(m, end(m));
  const score = [0, 0], produced = [0, 0];
  for (const s of m.seats) {
    score[s.team]! += s.stock;
    produced[s.team]! += s.produced;
  }
  m.winner = -1;
  if (m.forfeitTeam >= 0) m.winner = 1 - m.forfeitTeam;
  else if (score[0]! > score[1]!) m.winner = 0;
  else if (score[1]! > score[0]!) m.winner = 1;
  else if (produced[0]! > produced[1]!) m.winner = 0;
  else if (produced[1]! > produced[0]!) m.winner = 1;
  m.summary = m.seats.map((s) => ({
    playerId: s.playerId,
    name: s.name,
    team: s.team,
    race: s.race,
    score: s.stock,
    produced: s.produced,
    eloDelta: 0,
  }));
  m.events = [];
  if (m.level) m.level.result = levelResult(m);
  m.settled = true;
  m.proof = createHash("sha256").update((m.journal ?? []).join("\n")).digest("hex");
}

// ── Reads ──

/** The match as it stands at t, every arrived attack applied, without changing the stored state. */
export function view(m: MatchState, t: number): MatchView {
  const v: MatchState = structuredClone(m);
  if (!v.settled && start(v) !== 0) resolveUntil(v, t);
  const st = status(v, t);
  const tm = timings(v);
  const out: MatchView = {
    id: v.id,
    format: v.format,
    length: v.length,
    status: st,
    now: t,
    createdAt: v.createdAt,
    lobbyDeadline: v.lobbyDeadline,
    startAt: start(v),
    endAt: end(v),
    ranked: v.ranked,
    ...(v.onChain ? { onChain: true } : {}),
    forfeitTeam: v.forfeitTeam,
    ratsDuration: tm.ratsDuration,
    finalRushSeconds: R.FinalRushSeconds,
    ...(v.level ? { campaign: levelView(v) } : {}),
    ...(v.invite ? { invite: { ...structuredClone(v.invite), pending: invitesPending(v) } } : {}),
    chaseShareBP: R.chaseShareBP,
    trapSettings: Array.from({ length: R.NumTrapSettings }, (_, i) => R.trapSetting(i, v.length)),
    raidShieldDuration: tm.raidShield,
    caveInDuration: tm.caveInDuration,
    sendFeeBP: R.SendFeeBP,
    trolls: (v.trolls ?? []).map((tr) => ({
      at: start(v) + tr.offset,
      until: start(v) + tr.offset + tr.duration,
      hp: tr.hp,
      maxHp: tr.maxHp,
      chest: tr.chest,
      damage: [...tr.damage],
      over: tr.over,
    })),
    convoyFeeBP: R.ConvoyFeeBP,
    convoyTravel: tm.travelConvoy,
    maxClicksPerSecond: R.MaxClicksPerSecond,
    mineWindow: R.MineWindow,
    mineGrace: R.MineGrace,
    maxHeroes: R.MaxHeroes,
    maxGuardPosts: R.MaxGuardPosts,
    maxHeroLevel: R.MaxHeroLevel,
  };
  out.emotes = (v.emotes ?? []).filter((e) => t - e.at < 15).map((e) => ({ ...e }));
  if (v.settled) {
    out.winner = v.winner;
    out.summary = v.summary ?? [];
    out.proof = v.proof;
    return out;
  }
  const running = st === "running";
  out.players = v.seats.map((s, i) => seatView(v, i, s, t, running));
  out.incoming = v.events.map(
    (e): IncomingAttack => ({
      id: e.id,
      kind: e.kind,
      ...(e.setting !== undefined ? { setting: e.setting } : {}),
      ...(e.kind === AttackKind.Convoy ? { gems: e.cost } : {}),
      ...(e.convoy !== undefined ? { convoy: e.convoy } : {}),
      from: e.from,
      to: e.to,
      launchedAt: e.launched,
      arriveAt: e.arrive,
    }),
  );
  out.intrusions = (v.intrusions ?? []).map((x) => intrusionView(v, x, t));
  out.log = v.log.map((l) => ({ ...l }));
  return out;
}

/** An intrusion as the app shows it: its intruders, and what it took from the mine so far against what it would take left alone. */
function intrusionView(m: MatchState, x: IntrusionState, t: number): IntrusionView {
  const stop = Math.min(end(m) || Infinity, x.until);
  const now = Math.min(t, stop);
  let taken = 0, potential = 0;
  if (x.kind === AttackKind.Rats || x.kind === AttackKind.Trap) {
    x.share.forEach((d, i) => {
      taken += d * Math.max(0, Math.min(now, x.chasedAt[i] || Infinity) - x.landed);
      potential += d * Math.max(0, stop - x.landed);
    });
  } else if (x.kind === AttackKind.Raid) {
    taken = x.escaped ?? 0;
    potential = x.share.reduce((a, b) => a + b, 0);
  } else {
    const cleared = x.health.every((h) => h === 0) ? Math.max(...x.chasedAt) : Infinity;
    taken = (x.loss ?? 0) * Math.max(0, Math.min(now, cleared) - x.landed);
    potential = (x.loss ?? 0) * Math.max(0, stop - x.landed);
  }
  return {
    id: x.id,
    kind: x.kind,
    from: x.from,
    to: x.to,
    landedAt: x.landed,
    until: x.until,
    health: [...x.health],
    maxHealth: x.maxHealth,
    chasedAt: [...x.chasedAt],
    share: [...x.share],
    ...(x.building !== undefined ? { building: x.building, loss: x.loss ?? 0 } : {}),
    ...(x.setting !== undefined ? { setting: x.setting } : {}),
    overAt: x.overAt,
    taken,
    potential,
  };
}

function seatView(m: MatchState, i: number, s: SeatState, t: number, running: boolean): SeatView {
  const pub = racePublic(m);
  const race = s.race;
  const current = rate(m, s, t);
  const buildings: number[] = [], costs: number[] = [], milestones: number[] = [], nextMilestones: number[] = [], gains: number[] = [];
  for (let b = Building.Burrow; b < R.NumBuildings; b++) {
    const n = b === Building.Burrow ? 1 : (s.buildings[b] ?? 0);
    buildings.push(n);
    milestones.push(R.milestone(b, n));
    nextMilestones.push(R.nextMilestone(b, n));
    // The Deep Drill only where the workshop opens: elsewhere, no price and no gain.
    if (b === Building.Burrow || !pub || (b === Building.DeepDrill && (m.level || !R.workshopOpen(m.length)))) {
      costs.push(0);
      gains.push(0);
    } else {
      costs.push(buildingPriceOf(m, s, b, n, t));
      const more = [...s.buildings];
      more[b] = n + 1;
      gains.push(baseRateOf(s, more) - baseRateOf(s));
    }
  }
  let ratsCost = 0, raidCost = 0, caveInCost = 0, protection = 0, protectionNext = 0;
  let ratsTravel = 0, raidTravel = 0, caveInTravel = 0;
  let gain = 0, pickaxeNext = 0, instinctNext = 0;
  if (pub) {
    protection = protectionOf(s);
    protectionNext = R.strongboxProtection(race, s.buildings[Building.Strongbox]! + 1, reinforced(s));
    ratsTravel = R.travel(AttackKind.Rats, race, pace(m));
    raidTravel = R.travel(AttackKind.Raid, race, pace(m));
    caveInTravel = R.travel(AttackKind.CaveIn, race, pace(m));
    gain = clickGain(m, s, t);
    const rush = t >= end(m) - R.FinalRushSeconds;
    pickaxeNext = R.clickGain(race, s.upgrades[Upgrade.Pickaxe]! + 1, s.upgrades[Upgrade.Instinct]!, instinctBase(s, t), pathsOf(s), rush, inFever(s, t), modsOf(s).tapBP);
    instinctNext = R.clickGain(race, s.upgrades[Upgrade.Pickaxe]!, s.upgrades[Upgrade.Instinct]! + 1, instinctBase(s, t), pathsOf(s), rush, inFever(s, t), modsOf(s).tapBP);
    ratsCost = R.attackCost(AttackKind.Rats, race, current);
    // With Wallwalk armed, the next raid is free.
    raidCost = s.wallwalk ? 0 : R.attackCost(AttackKind.Raid, race, current);
    caveInCost = R.attackCost(AttackKind.CaveIn, race, current);
  }
  const hired = R.heroCount(s.heroes);
  return {
    seat: i,
    playerId: s.playerId,
    name: s.name,
    team: s.team,
    race: pub ? race : -1,
    revealed: pub,
    ...(s.skins ? { skins: { ...s.skins } } : {}),
    ...(s.decorations ? { decorations: { ...s.decorations } } : {}),
    ...(s.emotesOwned ? { emotesOwned: [...s.emotesOwned] } : {}),
    surrendered: s.surrendered,
    stock: s.stock,
    produced: s.produced,
    rate: running ? current : 0,
    nextChangeAt: nextChange(m, s, t),
    buildings,
    nextCost: costs,
    milestone: milestones,
    nextMilestone: nextMilestones,
    buildingGain: gains,
    protection,
    protectionNext,
    ratsLoss: m.seats.map((target) => ratsEstimate(m, s, target, t)),
    raidLoot: m.seats.map((target) => raidEstimate(m, s, target, t)),
    attackTravel: [ratsTravel, raidTravel, caveInTravel],
    caveInLoss: m.seats.map((target) => caveInEstimate(m, s, target, t)),
    clickGain: gain,
    clickGainAfter: [pickaxeNext, instinctNext],
    paths: [...pathsOf(s)],
    forkOpen: Array.from({ length: R.NumForks }, (_, f) => running && pathsOf(s)[f] === 0 && R.forkReached(f, s.buildings, s.upgrades)),
    pathGain: pub ? pathGains(m, s, instinctBase(s, t)) : Array.from({ length: R.NumForks }, () => [0, 0]),
    minedAt: s.minedAt,
    mineBank: s.mineBank,
    mined: s.tally?.[Stat.HandMined] ?? 0,
    upgrades: [s.upgrades[0]!, s.upgrades[1]!],
    upgradeCost: [R.lengthPrice(pace(m), R.upgradeCost(Upgrade.Pickaxe, s.upgrades[0]!)), R.lengthPrice(pace(m), R.upgradeCost(Upgrade.Instinct, s.upgrades[1]!))],
    attackCost: [ratsCost, raidCost, caveInCost],
    attackReadyAt: [s.cooldowns[ACTION_RATS]!, s.cooldowns[ACTION_RAID]!, s.cooldowns[ACTION_CAVEIN] ?? 0],
    sendReadyAt: s.cooldowns[ACTION_SEND] ?? 0,
    trapCost: pub ? R.attackCost(AttackKind.Trap, race, current) : 0,
    trapReadyAt: s.cooldowns[ACTION_TRAP] ?? 0,
    trapTravel: pub ? R.travel(AttackKind.Trap, race, pace(m)) : 0,
    trapTaps: m.seats.map((target) => trapEstimate(m, s, target, t)),
    interceptCost: pub ? R.attackCost(AttackKind.Intercept, race, current) : 0,
    interceptReadyAt: s.cooldowns[ACTION_INTERCEPT] ?? 0,
    interceptTravel: pub ? R.travel(AttackKind.Intercept, race, pace(m)) : 0,
    decoyCost: pub ? R.decoyCost(current) : 0,
    decoyReadyAt: s.cooldowns[ACTION_DECOY] ?? 0,
    ...workshopView(m, s, t, pub, current),
    inFlight: s.inFlight,
    tapPower: R.tapPower(race, s.heroes),
    thievesRun: R.thievesRun(pace(m), -1 as Race, s.heroes),
    raidShieldUntil: s.raidShieldUntil,
    effects: s.effects.map((e) => ({ ...e })),
    hireCost: pub && hired < R.MaxHeroes ? R.lengthPrice(pace(m), R.hireCost(hired)) : 0,
    wallwalk: s.wallwalk,
    heroes: Array.from({ length: R.NumHeroes }, (_, x) => heroView(m, s, x as Hero, pub, t)),
    heroLocks: [...(s.heroLocks ?? [0, 0, 0, 0, 0, 0])],
    ...(m.level ? { allowed: { open: m.level.open, attacks: s.bot ? m.level.botAttacks : m.level.attacks, tap: !closedByLevel(m, s, NoTap), chase: !closedByLevel(m, s, NoChase) } } : {}),
  };
}

/** What each path would give seat s now, its Instinct sharing `tapBase`: see SeatView.pathGain. */
function pathGains(m: MatchState, s: SeatState, tapBase: number): number[][] {
  const paths = pathsOf(s), race = s.race;
  const pickaxe = s.upgrades[Upgrade.Pickaxe]!, instinct = s.upgrades[Upgrade.Instinct]!;
  const prospectors = s.buildings[Building.Prospector] ?? 0;
  const at = (f: Fork, path: number) => paths.map((p, i) => (i === f ? path : p));
  const tap = (x: R.Paths, rush = false) => R.clickGain(race, pickaxe, instinct, tapBase, x, rush, false, modsOf(s).tapBP);
  const mines = (x: R.Paths) => baseRateOf(s, s.buildings, x);
  const prospector = (x: R.Paths) => R.modded(R.lengthPrice(pace(m), R.buildingCost(Building.Prospector, prospectors, race, s.heroes, x)), modsOf(s).buildBP);
  return [
    [mines(at(Fork.Prospectors, 1)) - mines(at(Fork.Prospectors, 0)), prospector(at(Fork.Prospectors, 0)) - prospector(at(Fork.Prospectors, 2))],
    [tap(at(Fork.Pickaxe, 1)) - tap(at(Fork.Pickaxe, 0)), tap(at(Fork.Pickaxe, 2)) - tap(at(Fork.Pickaxe, 0))],
    [tap(at(Fork.Instinct, 1)) - tap(at(Fork.Instinct, 0)), tap(at(Fork.Instinct, 2), true) - tap(at(Fork.Instinct, 0))],
  ];
}

/** A hero of seat s: its level and timers, and its passive and active at its level (level 1 before it is hired), then at the next. */
function heroView(m: MatchState, s: SeatState, x: Hero, pub: boolean, t: number): HeroView {
  const level = s.heroes[x]!;
  const shown = level === 0 ? 1 : level;
  const next = Math.min(shown + 1, R.MaxHeroLevel);
  let value = 0;
  if (pub) {
    if (x === Hero.Foreman) {
      const h = [...s.heroes];
      h[x] = shown;
      // Nothing while Overdrive doubles the buildings: the two do not add up.
      value = boostOn(s, Boost.Overdrive, t) ? 0 : buildingsRateOf(s, h);
    } else if (x === Hero.Engineer) value = R.AutomatonClicksPerSecond * clickGain(m, s, t);
    else if (x === Hero.FerretBreeder) value = huntable(m, s, t).length;
  }
  return {
    level,
    readyAt: s.heroReadyAt[x]!,
    until: s.heroUntil[x]!,
    levelCost: level > 0 && level < R.MaxHeroLevel ? R.lengthPrice(pace(m), R.heroLevelCost(level, x)) : 0,
    passive: R.heroPassive(x, shown),
    passiveNext: R.heroPassive(x, next),
    duration: R.heroDuration(x, shown, pace(m)),
    durationNext: R.heroDuration(x, next, pace(m)),
    cooldown: R.heroCooldown(x, shown, pace(m)),
    cooldownNext: R.heroCooldown(x, next, pace(m)),
    value,
  };
}

/** What a raid launched at t by `from` would steal from `to`: its stock projected to the arrival, defenses at their current state. */
function raidEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  const more = producedBy(m, to, t + R.travel(AttackKind.Raid, from.race, pace(m))).amount;
  const cost = R.attackCost(AttackKind.Raid, from.race, rate(m, from, t));
  const protection = from.wallwalk ? 0 : protectionOf(to);
  return R.raidLoot(to.stock + more, protection, from.race, from.heroes, cost);
}

/** The taps `to` would need to clear a trap from `from` set now, for each setting: as its health is set when it lands. */
function trapEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number[] {
  if (from.team === to.team || !racePublic(m)) return [];
  const cost = R.attackCost(AttackKind.Trap, from.race, rate(m, from, t));
  const power = R.tapPower(to.race, to.heroes);
  return Array.from({ length: R.NumTrapSettings }, (_, i) => {
    const health = R.intruderTaps(AttackKind.Trap, cost, clickGain(m, to, t, false, false), R.trapSetting(i, pace(m)).tapsBP) * R.BP;
    return Math.ceil(health / power);
  });
}

/** The production a cave-in from `from` would disable in `to`'s mine if it landed now. */
function caveInEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  return R.caveIn(to.race, to.buildings, disabled(to, t), to.heroes, pathsOf(to), craftsOf(to), modsOf(to).prodBP).loss;
}

/** What a Quake from `from` would cut each second from `to` if it landed now. */
function quakeEstimate(m: MatchState, from: SeatState, to: SeatState): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  return R.applyBP(buildingsRateOf(to), R.quakeCutBP);
}

/** The workshop's part of seat s's view: closed in 3 minutes and in a story level, where every price is 0. */
function workshopView(m: MatchState, s: SeatState, t: number, pub: boolean, current: number) {
  const open = pub && !m.level && R.workshopOpen(m.length);
  const crafts = [...craftsOf(s)];
  const gainOf = (b: Boost) => {
    if (b === Boost.GemFever) return R.boostLasts(b) * R.MaxClicksPerSecond * Math.max(0, R.clickGain(s.race, s.upgrades[Upgrade.Pickaxe]!, s.upgrades[Upgrade.Instinct]!, instinctBase(s, t), pathsOf(s), false, true, modsOf(s).tapBP) - clickGain(m, s, t, false));
    if (b === Boost.Overdrive) return t < s.heroUntil[Hero.Foreman]! ? 0 : R.boostLasts(b) * buildingsRateOf(s);
    return 0;
  };
  const boosts = [Boost.GemFever, Boost.Overdrive, Boost.CrystalShield];
  return {
    workshop: open,
    crafts,
    craftCost: crafts.map((done, c) => (open && done === 0 ? R.lengthPrice(pace(m), R.craftCost(c)) : 0)),
    craftGain: crafts.map((_, c) => (open ? R.craftGain(c, s.race, s.buildings, s.heroes, pathsOf(s), craftsOf(s)) : 0)),
    protectionReinforced: pub ? R.strongboxProtection(s.race, s.buildings[Building.Strongbox] ?? 0, true) : 0,
    boosts: boosts.map((b) => ({
      cost: open ? R.boostCost(b, current) : 0,
      readyAt: s.boostReadyAt?.[b] ?? 0,
      until: boostOn(s, b, t) ? boostUntil(s, b) : 0,
      lasts: R.boostLasts(b),
      cooldown: R.boostCooldown(b),
    })),
    boostGain: boosts.map((b) => (open ? gainOf(b) : 0)),
    quakeCost: open ? R.attackCost(AttackKind.Quake, s.race, current) : 0,
    quakeReadyAt: s.cooldowns[ACTION_QUAKE] ?? 0,
    quakeTravel: open ? R.travel(AttackKind.Quake, s.race, pace(m)) : 0,
    quakeLasts: R.quakeLasts(pace(m)),
    quakeLoss: m.seats.map((target) => (open ? quakeEstimate(m, s, target) : 0)),
  };
}

/** The production a wave of Rats from `from` would divert from `to` if it landed now. */
function ratsEstimate(m: MatchState, from: SeatState, to: SeatState, t: number): number {
  if (from.team === to.team || !racePublic(m)) return 0;
  return R.ratsDiversion(rate(m, to, t), from.heroes);
}

/** The next time the stock or production of seat s changes other than by its rate. */
function nextChange(m: MatchState, s: SeatState, t: number): number {
  let next = end(m);
  const earlier = (x: number) => {
    if (x > t && (next === 0 || x < next)) next = x;
  };
  for (const e of s.effects) {
    earlier(e.start);
    earlier(e.end);
  }
  if (m.events.length > 0) earlier(m.events[0]!.arrive);
  // Guard posts chase rats and traps; thieves reaching the bridge bring their attacker gems.
  earlier(nextGuardTick(m));
  const me = indexOf(m, s);
  for (const x of m.intrusions ?? []) if (x.overAt === 0 && x.kind === AttackKind.Raid && x.from === me) earlier(x.until);
  return next;
}

export function openMatchView(m: MatchState): OpenMatch {
  const perTeam = R.seatsOf(m.format) / 2;
  return {
    id: m.id,
    format: m.format,
    length: m.length,
    taken: m.seats.length,
    seats: R.seatsOf(m.format),
    free: [perTeam - teamSize(m, 0), perTeam - teamSize(m, 1)],
    lobbyDeadline: m.lobbyDeadline,
  };
}

// A match before it starts: its creation, a story
// level's match, and the lobby, where players take a seat, change
// race or leave, and friends answer an invite. When the lobby
// fills, the countdown starts.

import { AnyRace, Format, Length, NoGoal, type LevelDef, type Race } from "@kingofthemine/core";
import * as Rules from "../rules.ts";
import { fail, NumCooldownSlots, zeros, type Joiner, type MatchState, type SeatState } from "./state.ts";
import { NumStats } from "./log.ts";
import { levelRules } from "./story.ts";
import { callerSeat, isFull, indexOfSeat, seatOf, status, teamSize, timings } from "./time.ts";

function newSeat(joiner: Joiner, team: number, stock: number): SeatState {
  return {
    address: joiner.address,
    playerId: joiner.playerId,
    ...(joiner.chainId !== undefined ? { chainId: joiner.chainId } : {}),
    name: joiner.name,
    team,
    race: joiner.race,
    bot: joiner.bot,
    stock,
    lastUpdate: 0,
    produced: 0,
    buildings: zeros(Rules.NumBuildings),
    effects: [],
    cooldowns: zeros(NumCooldownSlots),
    raidShieldUntil: 0,
    inFlight: 0,
    surrendered: false,
    upgrades: zeros(Rules.NumUpgrades),
    mineBank: 0,
    minedAt: 0,
    mineValue: 0,
    heroes: zeros(Rules.NumHeroes),
    heroRank: zeros(Rules.NumHeroes),
    heroReadyAt: zeros(Rules.NumHeroes),
    heroUntil: zeros(Rules.NumHeroes),
    wallwalk: false,
    heroLocks: joiner.heroLocks ?? zeros(Rules.NumHeroes), // every hero unlocked: a bot
    paths: zeros(Rules.NumForks),
    crafts: zeros(Rules.NumCrafts),
    boostUntil: zeros(Rules.NumBoosts),
    boostReadyAt: zeros(Rules.NumBoosts),
    tally: zeros(NumStats),
    ...(joiner.skins ? { skins: joiner.skins } : {}),
    ...(joiner.decorations && Object.keys(joiner.decorations).length ? { decorations: joiner.decorations } : {}),
    ...(joiner.emotesOwned?.length ? { emotesOwned: joiner.emotesOwned } : {}),
  };
}

function checkRace(race: number): Race {
  if (!Number.isInteger(race) || race < 0 || race >= Rules.NumRaces) fail("unknown race");
  return race as Race;
}

export function newMatch(id: number, format: Format, length: Length, now: number, creator: Joiner): MatchState {
  if (format !== Format.Duel && format !== Format.Teams) fail("unknown format");
  if (length !== Length.Short && length !== Length.Medium && length !== Length.Long) fail("unknown length");
  checkRace(creator.race);
  return {
    id,
    format,
    length,
    createdAt: now,
    lobbyDeadline: now + Rules.timingsFor(length).lobby,
    startAt: 0,
    ranked: false,
    cancelled: false,
    settled: false,
    winner: -1,
    endedAt: 0,
    surrenderTeam: -1,
    seats: [newSeat(creator, 0, Rules.startingStock(length))],
    events: [],
    intrusions: [],
    guardTick: 0,
    nextEventId: 0,
    log: [],
    emotes: [],
    summary: null,
    trolls: Rules.trollOffsets(length).map((offset) => ({
      offset,
      duration: Rules.trollDuration(length),
      hp: -1,
      maxHp: 0,
      chest: 0,
      damage: [],
      over: false,
    })),
  };
}

/**
 * A story level against a bot: a 1v1 that the bot joins, with the
 * level's length, starting stock, trolls and rules. Its timings (travel,
 * effects) are those of the story pace (Rules.StoryPace), a 4-minute match.
 */
export function newLevelMatch(id: number, now: number, creator: Joiner, def: LevelDef): MatchState {
  if (!Number.isInteger(def.seconds) || def.seconds < 60 || def.seconds > 900) fail("a level lasts 60 to 900 seconds");
  const rules = levelRules(def);
  if (rules.you !== AnyRace && creator.race !== rules.you) fail("this level is played with another race");
  const match = newMatch(id, Format.Duel, Length.Short, now, creator);
  match.seconds = def.seconds;
  match.startStock = def.stock;
  match.seats[0]!.stock = def.stock;
  const mods = { tapBP: rules.tapBP, buildBP: rules.buildBP, prodBP: rules.prodBP };
  if (mods.tapBP !== Rules.BP || mods.buildBP !== Rules.BP || mods.prodBP !== Rules.BP) match.seats[0]!.mods = mods;
  const duration = Rules.trollDuration(Rules.StoryPace);
  match.trolls = [Math.floor(def.seconds / 4), Math.floor((3 * def.seconds) / 4)]
    .slice(0, Math.max(0, Math.min(2, def.trolls)))
    .map((offset) => ({ offset, duration, hp: -1, maxHp: 0, chest: 0, damage: [], over: false }));
  const second = def.goal2 !== undefined && def.goal2 !== NoGoal ? { goal2: def.goal2, target2: def.target2 } : {};
  match.level = {
    n: def.n,
    name: def.name,
    open: def.open,
    attacks: def.attacks,
    botAttacks: def.botAttacks,
    goal: def.goal,
    target: def.target,
    stars: [...def.stars],
    rules,
    ...second,
  };
  return match;
}

/** Seats a player; team 0, 1, or -1 for the first team with a free seat. When the lobby fills, the countdown starts. */
export function join(match: MatchState, joiner: Joiner, team: number, now: number) {
  if (status(match, now) !== "lobby") fail("this match is not open");
  checkRace(joiner.race);
  if (seatOf(match, joiner.address)) fail("already in this match");
  const perTeam = Rules.seatsOf(match.format) / 2;
  if (match.invite) {
    const invited =
      joiner.chainId !== undefined &&
      match.invite.to.includes(joiner.chainId) &&
      !match.invite.declined.includes(joiner.chainId);
    if (joiner.bot ? invitesPending(match) > 0 : !invited) {
      fail(joiner.bot ? "this match waits for the friends invited" : "this match is only for the friends invited");
    }
    if (invited && team === -1) team = match.invite.team;
  }
  if (team === -1) team = teamSize(match, 0) >= perTeam ? 1 : 0;
  if (team !== 0 && team !== 1) fail("team is 0, 1 or -1");
  if (teamSize(match, team) >= perTeam) fail("this team is full");
  if (match.level && !joiner.bot) fail("a story level is played alone, against a bot");
  const rules = match.level?.rules;
  const seat = newSeat(joiner, team, rules ? rules.botStock : (match.startStock ?? Rules.startingStock(match.length)));
  if (rules && rules.botProdBP !== Rules.BP) seat.mods = { ...Rules.noMods, prodBP: rules.botProdBP };
  match.seats.push(seat);
  if (isFull(match)) match.startAt = now + timings(match).countdown;
}

/** The friends invited to a match who have neither come nor said no. */
export function invitesPending(match: MatchState): number {
  const invite = match.invite;
  if (!invite) return 0;
  const seated = new Set(match.seats.map((seat) => seat.chainId));
  return invite.to.filter((id) => !seated.has(id) && !invite.declined.includes(id)).length;
}

/** A friend says no to an invite: their seat may go to a bot. */
export function declineInvite(match: MatchState, chainId: number, now: number) {
  const invite = match.invite;
  if (!invite || status(match, now) !== "lobby" || !invite.to.includes(chainId)) return fail("no invite to this match");
  if (match.seats.some((seat) => seat.chainId === chainId)) fail("you are already in this match");
  if (!invite.declined.includes(chainId)) invite.declined.push(chainId);
}

/** Changes a player's race while the lobby is open. */
export function changeRace(match: MatchState, address: string, race: number, now: number) {
  if (status(match, now) !== "lobby") fail("races are locked once the lobby is full");
  callerSeat(match, address).race = checkRace(race);
}

/** Removes a player from a lobby. An empty lobby is cancelled. */
export function leave(match: MatchState, address: string, now: number) {
  if (status(match, now) !== "lobby") fail("this match is not open");
  const seat = callerSeat(match, address);
  match.seats.splice(indexOfSeat(match, seat), 1);
  if (match.seats.length === 0) match.cancelled = true;
}

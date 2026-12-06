// A match before it starts: its creation, a story
// level's match, and the lobby, where players take a seat, change
// race or leave, and friends answer an invite. When the lobby
// fills, the countdown starts.

import { AnyRace, Format, Length, NoGoal, type LevelDef, type Race } from "@kingofthemine/core";
import * as R from "../rules.ts";
import { fail, NumCooldownSlots, StartingStock, zeros, type Joiner, type MatchState, type SeatState } from "./state.ts";
import { levelRules } from "./story.ts";
import { callerSeat, full, seatIndex, seatOf, status, teamSize, timings } from "./time.ts";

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
    buildings: zeros(R.NumBuildings),
    effects: [],
    cooldowns: zeros(NumCooldownSlots),
    raidShieldUntil: 0,
    inFlight: 0,
    surrendered: false,
    upgrades: zeros(R.NumUpgrades),
    mineBank: 0,
    minedAt: 0,
    mineValue: 0,
    heroes: zeros(R.NumHeroes),
    heroRank: zeros(R.NumHeroes),
    heroReadyAt: zeros(R.NumHeroes),
    heroUntil: zeros(R.NumHeroes),
    wallwalk: false,
    heroLocks: j.heroLocks ?? zeros(R.NumHeroes),
    crafts: zeros(R.NumCrafts),
    boostUntil: zeros(R.NumBoosts),
    boostReadyAt: zeros(R.NumBoosts),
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
    surrenderTeam: -1,
    seats: [newSeat(creator, 0)],
    events: [],
    nextEventId: 0,
    log: [],
    summary: null,
    trolls: R.trollOffsets(length).map((offset) => ({
      offset,
      duration: R.trollDuration(length),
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
 * effects) are those of the story pace (R.StoryPace), a 4-minute match.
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
  m.level = {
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
  return m;
}

/** Seats a player; team 0, 1, or -1 for the first team with a free seat. When the lobby fills, the countdown starts. */
export function join(m: MatchState, j: Joiner, team: number, t: number) {
  if (status(m, t) !== "lobby") fail("this match is not open");
  checkRace(j.race);
  if (seatOf(m, j.address)) fail("already in this match");
  const perTeam = R.seatsOf(m.format) / 2;
  if (m.invite) {
    const invited =
      j.chainId !== undefined && m.invite.to.includes(j.chainId) && !m.invite.declined.includes(j.chainId);
    if (j.bot ? invitesPending(m) > 0 : !invited)
      fail(j.bot ? "this match waits for the friends invited" : "this match is only for the friends invited");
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
  const invite = m.invite;
  if (!invite) return 0;
  const seated = new Set(m.seats.map((s) => s.chainId));
  return invite.to.filter((id) => !seated.has(id) && !invite.declined.includes(id)).length;
}

/** A friend says no to an invite: their seat may go to a bot. */
export function declineInvite(m: MatchState, chainId: number, t: number) {
  const invite = m.invite;
  if (!invite || status(m, t) !== "lobby" || !invite.to.includes(chainId)) return fail("no invite to this match");
  if (m.seats.some((s) => s.chainId === chainId)) fail("you are already in this match");
  if (!invite.declined.includes(chainId)) invite.declined.push(chainId);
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
  m.seats.splice(seatIndex(m, s), 1);
  if (m.seats.length === 0) m.cancelled = true;
}

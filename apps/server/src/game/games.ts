// Every match the server referees, and the players who play them. The
// server is the referee: a move is applied here, in
// memory, and costs no transaction. Only the result of a match goes to the
// chain, once it is settled (results.ts).
//
// Games holds the matches and the players, and answers the modules; the
// rest lives in games/, one concern per file:
//
//   store.ts           what is saved, and the store's interface (GameStore)
//   saving.ts          when it is saved: half a second after a change, only what changed
//   journals.ts        the journal of the moves of each match, its proof
//   oneMatchAtATime.ts a player sits in one match at a time; the wait after a ranked leave
//   moves.ts           each move to its rule
//   sweep.ts           settling the ended matches, each on its own; forgetting old ones

import {
  Format,
  type Decorations,
  type FriendInvite,
  type Length,
  type LevelDef,
  type MatchView,
  type Move,
  type OpenMatch,
  type PlayerMatch,
  type Race,
  type Skins,
} from "@kingofthemine/core";
import { NotFound } from "../errors.ts";
import { MatchJournals } from "./games/journals.ts";
import { applyMove } from "./games/moves.ts";
import { OneMatchAtATime } from "./games/oneMatchAtATime.ts";
import { SaveScheduler } from "./games/saving.ts";
import type { GameStore, PlayerRecord, Recorded } from "./games/store.ts";
import { forgettable, goesOnChain, readyToSettle, restore, settleAllOrNothing } from "./games/sweep.ts";
import * as MatchEngine from "./match.ts";
import { MaxMoves, offeredLengths, seatsOf } from "./rules.ts";
import { heroLocks, raceLocked } from "./unlocks.ts";

export type {
  GameStore,
  GamesChanges,
  LoadedMatch,
  PlayerRecord,
  Recorded,
  SavedGames,
  SavedMatch,
} from "./games/store.ts";

/**
 * One move of a player, as the app and the bots send it: its shape is
 * declared once, in packages/core (server.ts), for the app, the server and
 * the bots. Several moves sent together apply all or none.
 */
export type { Move };

const maxOpenListed = 20;
const maxPlayerListed = 10;

export class Games {
  private nextMatchId = 0;
  private nextPlayerId = 0;
  private readonly players = new Map<string, PlayerRecord>(); // by address
  private readonly matches = new Map<number, MatchEngine.MatchState>();
  private readonly journals = new MatchJournals();
  private unrecorded: number[] = [];
  private readonly saving: SaveScheduler;
  private readonly oneMatch = new OneMatchAtATime(
    () => this.matches.values(),
    (address) => this.homeOf(address),
  );
  /** The matches whose settlement failed, logged once each: the sweep tries them again. */
  private readonly unsettleable = new Set<number>();

  /** Called once for every match settled, before its result goes to the chain: Settlement (progress/settlement.ts) counts it there. */
  onSettle: ((match: MatchEngine.MatchState) => void) | null = null;
  /** Called when a lobby fills: the server notes then each seat's player on chain (freezeChainId). */
  onFull: ((match: MatchEngine.MatchState) => void) | null = null;
  /**
   * The home of a key (homes.ts): every key of a player has the same home,
   * so that a player plays one match at a time on all their devices.
   * Without it, each key is its own home.
   */
  homeOf: (address: string) => string = (address) => address;
  /** The address the chain knows a key by: its wallet's for a key of a wallet signed in off chain (wallets.ts), else its own. */
  chainAddressOf: (address: string) => string = (address) => address;
  /** What a player brings into a match from the shop: the skins and decorations they wear and the emotes they own. */
  seatExtras: ((address: string) => { skins?: Skins; decorations?: Decorations; emotesOwned?: number[] }) | null = null;
  /** A player's level, which unlocks races and heroes; every level is open without it. */
  levelOf: (address: string) => number = () => Number.MAX_SAFE_INTEGER;

  constructor(
    store: GameStore,
    readonly clock: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    this.saving = new SaveScheduler(store, {
      counters: () => ({ nextMatchId: this.nextMatchId, nextPlayerId: this.nextPlayerId }),
      player: (address) => this.players.get(address),
      savedMatch: (matchId) => {
        const match = this.matches.get(matchId);
        const journal = this.journals.savedWith(matchId);
        return match && journal ? { ...match, journal } : match;
      },
      unrecorded: () => this.unrecorded,
    });
    const saved = store.load();
    if (!saved) return;
    this.nextMatchId = saved.nextMatchId;
    this.nextPlayerId = saved.nextPlayerId;
    for (const player of saved.players) this.players.set(player.address, player);
    for (const { journal, ...stored } of saved.matches) {
      const match = MatchEngine.fromStored(stored);
      this.matches.set(match.id, match);
      if (journal) this.journals.restore(match.id, journal);
    }
    this.unrecorded = saved.unrecorded;
  }

  // ── Players ──

  /** The player of an address, created on its first visit. */
  player(address: string, bot = false, name = ""): PlayerRecord {
    let player = this.players.get(address);
    if (!player) {
      player = { id: ++this.nextPlayerId, address, name, bot };
      this.players.set(address, player);
      this.saving.playerAdded(address);
    }
    return player;
  }

  playerOf(address: string): PlayerRecord | null {
    return this.players.get(address) ?? null;
  }

  // ── Lobby ──

  /** A player about to take a seat. Bots play every race and hero; players what their level unlocked. */
  private joiner(address: string, race: Race, chainId?: number): MatchEngine.Joiner {
    const player = this.player(address);
    const level = player.bot ? Number.MAX_SAFE_INTEGER : this.levelOf(address);
    const locked = raceLocked(level, race);
    if (locked) throw new MatchEngine.GameError(locked);
    const extras = player.bot ? null : (this.seatExtras?.(address) ?? null);
    return {
      address,
      playerId: player.id,
      name: player.name,
      race,
      bot: player.bot,
      heroLocks: heroLocks(level),
      ...(extras ?? {}),
      ...(chainId !== undefined ? { chainId } : {}),
    };
  }

  /** Keeps a new match: every check passed, the player leaves the lobbies they waited in. */
  private register(match: MatchEngine.MatchState, address: string): number {
    this.freeFor(address);
    this.nextMatchId = match.id;
    this.matches.set(match.id, match);
    this.saving.matchChanged(match.id);
    return match.id;
  }

  create(address: string, format: Format, length: Length, race: Race, chainId?: number): number {
    if (!offeredLengths.includes(length)) throw new MatchEngine.GameError("matches last 3 or 5 minutes for now");
    const creator = this.joiner(address, race, chainId);
    return this.register(MatchEngine.newMatch(this.nextMatchId + 1, format, length, this.clock(), creator), address);
  }

  /**
   * Sends the result of a match to the chain once settled: the queue seated
   * only ranked players in it. The chain keeps only these matches,
   * the ones that change the ratings.
   */
  markOnChain(matchId: number) {
    this.match(matchId).onChain = true;
    this.saving.matchChanged(matchId);
  }

  /**
   * A match only for friends: the inviter takes the
   * first seat, the friends invited join the other team in a 1v1 and the
   * inviter's in a 2v2. Never listed; only they take the seats until each
   * came or said no.
   */
  createInvite(
    address: string,
    format: Format,
    length: Length,
    race: Race,
    invite: { from: number; fromName: string; to: number[]; names: string[] },
  ): number {
    if (invite.to.length === 0 || invite.to.length >= seatsOf(format)) {
      throw new MatchEngine.GameError("invite one friend, or up to three in a 2v2");
    }
    const matchId = this.create(address, format, length, race, invite.from);
    const match = this.match(matchId);
    match.invite = { ...invite, team: format === Format.Teams && invite.to.length === 1 ? 0 : 1, declined: [] };
    // Three friends in a 2v2: one joins the inviter, two the other team; they pick their team when they join.
    if (invite.to.length > 1) match.invite.team = -1;
    this.saving.matchChanged(matchId);
    return matchId;
  }

  /** The invites waiting for a player of the chain: lobbies of friends they may join and did not answer. */
  invitesFor(chainId: number): FriendInvite[] {
    const now = this.clock();
    const invites: FriendInvite[] = [];
    for (const match of this.matches.values()) {
      const invite = match.invite;
      if (!invite || MatchEngine.status(match, now) !== "lobby") continue;
      if (!invite.to.includes(chainId) || invite.declined.includes(chainId)) continue;
      if (match.seats.some((seat) => seat.chainId === chainId)) continue;
      invites.push({
        matchId: match.id,
        from: invite.from,
        fromName: invite.fromName,
        format: match.format,
        length: match.length,
        lobbyDeadline: match.lobbyDeadline,
      });
    }
    return invites;
  }

  /** A friend says no to an invite. */
  declineInvite(matchId: number, chainId: number) {
    MatchEngine.declineInvite(this.match(matchId), chainId, this.clock());
    this.saving.matchChanged(matchId);
  }

  /** A story level for one player, waiting for its bot: never listed among the open lobbies, never recorded on chain. */
  createLevel(address: string, race: Race, def: LevelDef): number {
    const creator = this.joiner(address, race);
    return this.register(MatchEngine.newLevelMatch(this.nextMatchId + 1, this.clock(), creator, def), address);
  }

  /**
   * Seats a player; `chainId`, their number on chain, opens a match only for
   * friends to the ones invited. Every check runs first, on a copy of the
   * match: a player refused (the lobby filled, the team is full, the match
   * is for friends, the race is locked) stays in the lobby they waited in.
   */
  join(matchId: number, address: string, race: Race, team = -1, chainId?: number) {
    const match = this.match(matchId);
    const joiner = this.joiner(address, race, chainId);
    const now = this.clock();
    MatchEngine.join(structuredClone(match), joiner, team, now);
    this.freeFor(address, matchId);
    MatchEngine.join(match, joiner, team, now);
    this.saving.matchChanged(matchId);
    if (MatchEngine.isFull(match) && !match.level) this.onFull?.(match);
  }

  /**
   * One match at a time per player: a player who
   * takes a seat leaves the lobbies they wait in, and cannot take one while
   * a match of theirs starts or runs. Bots play several matches at once.
   */
  private freeFor(address: string, exceptMatchId?: number) {
    if (this.player(address).bot) return;
    const now = this.clock();
    if (this.oneMatch.isBusy(address, now)) {
      throw new MatchEngine.GameError("you are playing a match already: finish it first");
    }
    for (const waiting of this.oneMatch.waitingSeats(address, now, exceptMatchId)) {
      MatchEngine.leave(this.match(waiting.matchId), waiting.address, now);
      this.saving.matchChanged(waiting.matchId);
    }
  }

  /** Whether a player has a match that starts or runs, on any of their keys. */
  busy(address: string): boolean {
    return this.oneMatch.isBusy(address, this.clock());
  }

  /**
   * Seconds before "Find a player" takes a player again, on any of their
   * keys: RankedLeaveWait after they surrendered a ranked match; 0 when
   * they may queue now.
   */
  queueWait(address: string): number {
    return this.oneMatch.queueWait(address, this.clock());
  }

  changeRace(matchId: number, address: string, race: Race) {
    const locked = this.player(address).bot ? null : raceLocked(this.levelOf(address), race);
    if (locked) throw new MatchEngine.GameError(locked);
    MatchEngine.changeRace(this.match(matchId), address, race, this.clock());
    this.saving.matchChanged(matchId);
  }

  leave(matchId: number, address: string) {
    MatchEngine.leave(this.match(matchId), address, this.clock());
    this.saving.matchChanged(matchId);
  }

  // ── Play ──

  /**
   * Applies a player's moves in order, all or none. Returns what each move
   * gave (applyMove, games/moves.ts).
   */
  play(matchId: number, address: string, moves: Move[]): number[] {
    if (!Array.isArray(moves) || moves.length === 0 || moves.length > MaxMoves) {
      throw new MatchEngine.GameError(`send 1 to ${MaxMoves} moves`);
    }
    const match = this.match(matchId);
    const backup = structuredClone(match);
    const now = this.clock();
    try {
      const results = moves.map((move) => applyMove(match, address, move, now));
      // The journal of the match: every move applied, in order; its sha256 goes to the chain with the result.
      const seatIndex = match.seats.findIndex((seat) => seat.address === address);
      this.journals.append(matchId, now, seatIndex, moves);
      this.saving.matchChanged(matchId);
      return results;
    } catch (err) {
      restore(match, backup);
      throw err;
    }
  }

  // ── Reads ──

  match(matchId: number): MatchEngine.MatchState {
    const match = this.matches.get(matchId);
    if (!match) throw new NotFound("unknown match");
    return match;
  }

  /** The journal of a settled match, to check its proof; null before the settlement, while it would tell secrets. */
  journal(matchId: number): { proof: string; lines: string[] } | null {
    const match = this.match(matchId);
    if (!match.settled) return null;
    return { proof: match.proof ?? "", lines: [...this.journals.linesOf(matchId)] };
  }

  /** The match as everyone sees it: a player sees the same as the others, races aside while the lobby is open. */
  view(matchId: number): MatchView {
    const view = MatchEngine.view(this.match(matchId), this.clock());
    if (view.summary) view.recorded = !this.unrecorded.includes(matchId);
    return view;
  }

  /** Open lobbies, oldest first. */
  openMatches(): OpenMatch[] {
    const now = this.clock();
    const lobbies: OpenMatch[] = [];
    for (const match of this.matches.values()) {
      if (MatchEngine.status(match, now) !== "lobby" || match.level || match.invite) continue;
      lobbies.push(MatchEngine.openMatchView(match));
      if (lobbies.length >= maxOpenListed) break;
    }
    return lobbies;
  }

  /** The latest matches of a player, newest first. */
  playerMatches(playerId: number): PlayerMatch[] {
    const now = this.clock();
    const latest: PlayerMatch[] = [];
    const newestFirst = [...this.matches.values()].sort((left, right) => right.id - left.id);
    for (const match of newestFirst) {
      if (!match.seats.some((seat) => seat.playerId === playerId)) continue;
      latest.push({ id: match.id, format: match.format, length: match.length, status: MatchEngine.status(match, now) });
      if (latest.length >= maxPlayerListed) break;
    }
    return latest;
  }

  /** The match a player plays now, started and not over, with when it ends; null when none. */
  playingNow(address: string): { id: number; endAt: number } | null {
    return this.oneMatch.playingNow(address, this.clock());
  }

  /**
   * Notes the player on chain of a seat, once the lobby is full: the result
   * goes to that player even if the key leaves it during the match.
   * Does nothing for a seat that has one already.
   */
  freezeChainId(matchId: number, address: string, chainId: number) {
    const seat = this.matches.get(matchId)?.seats.find((candidate) => candidate.address === address);
    if (!seat || seat.bot || seat.chainId !== undefined) return;
    seat.chainId = chainId;
    this.saving.matchChanged(matchId);
  }

  /**
   * Whether a key sits in a match whose result is not on chain yet: until
   * then, it must keep its player, so that a loser cannot move their result
   * to another account.
   */
  inMatch(address: string): boolean {
    if (this.activeMatchesOf(address).length > 0) return true;
    return this.toRecord().some((match) => !!MatchEngine.seatOf(match, address));
  }

  /** The matches a player is seated in that are not over: what the bots play. */
  activeMatchesOf(address: string): number[] {
    const now = this.clock();
    const active: number[] = [];
    for (const match of this.matches.values()) {
      const matchStatus = MatchEngine.status(match, now);
      if (matchStatus === "settled" || matchStatus === "cancelled") continue;
      if (MatchEngine.seatOf(match, address)) active.push(match.id);
    }
    return active;
  }

  // ── Settlement and results ──

  /**
   * Settles every match whose last mined gems can no longer arrive, each on
   * its own, and forgets old ones. Returns the ids settled. A match the rules
   * cannot settle stays as it was, and the sweep goes on with the others.
   */
  sweep(): number[] {
    const now = this.clock();
    const settled: number[] = [];
    for (const match of [...this.matches.values()]) {
      if (readyToSettle(match, now) && this.settleOne(match, now)) settled.push(match.id);
      if (forgettable(match, now) && !this.unrecorded.includes(match.id)) {
        this.matches.delete(match.id);
        this.journals.forget(match.id);
        this.saving.matchForgotten(match.id);
      }
    }
    return settled;
  }

  /** Settles one match and counts it; false when the rules could not settle it. */
  private settleOne(match: MatchEngine.MatchState, now: number): boolean {
    const error = settleAllOrNothing(match, now, this.journals.linesOf(match.id));
    if (error !== null) {
      if (!this.unsettleable.has(match.id)) console.error(`settling #${match.id}:`, error);
      this.unsettleable.add(match.id);
      return false;
    }
    this.unsettleable.delete(match.id);
    this.saving.matchChanged(match.id);
    // Only a match of ranked players found by the queue goes on chain,
    // and it is queued first, so that a failing hook cannot keep its result
    // off the chain.
    const toChain = goesOnChain(match);
    if (toChain) {
      this.unrecorded.push(match.id);
      this.saving.countersChanged();
    }
    try {
      this.onSettle?.(match);
    } catch (err) {
      // The match stays settled and the server keeps running; only what the hook adds for it is lost.
      console.error(`counting #${match.id}:`, err);
    }
    // The others stay here: their experience is final at once, and reaches
    // the chain with the player's next result there.
    if (!toChain && !match.level) {
      for (const [seatIndex, line] of (match.summary ?? []).entries()) line.xp = match.seats[seatIndex]!.xp ?? 0;
    }
    return true;
  }

  /** The settled matches whose result goes on chain and is not there yet, oldest first. */
  toRecord(): MatchEngine.MatchState[] {
    return this.unrecorded.flatMap((matchId) => this.matches.get(matchId) ?? []);
  }

  /** Notes that a match's result is on chain, with the ratings the chain computed. */
  recorded(matchId: number, result: Recorded) {
    this.unrecorded = this.unrecorded.filter((other) => other !== matchId);
    this.saving.countersChanged();
    const match = this.matches.get(matchId);
    if (!match) return;
    match.ranked = result.ranked;
    for (const [seatIndex, line] of (match.summary ?? []).entries()) {
      line.eloDelta = result.eloDeltas[seatIndex] ?? 0;
      line.xp = result.xp[seatIndex] ?? 0;
    }
    this.saving.matchChanged(matchId);
  }

  // ── Saving ──

  /** Writes what changed now. */
  flush() {
    this.saving.flush();
  }
}

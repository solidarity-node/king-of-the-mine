// Every match the server referees, and the players who play them. The server is the referee: a move is applied here, in
// memory, and costs no transaction. Only the result of a match goes to the
// chain, once it is settled (results.ts).
//
// The state is saved half a second after a change (GameStore, in Postgres), so
// that a restart loses at most the last second of play.

import {
  Format,
  type FriendInvite,
  type Length,
  type LevelDef,
  type MatchView,
  type Move,
  type OpenMatch,
  type PlayerMatch,
  type Race,
  type Skins,
  type Decorations,
} from "@kingofthemine/core";
import { heroLocks, raceLocked } from "./unlocks.ts";
import * as M from "./match.ts";
import { offeredLengths, RankedLeaveWait, seatsOf } from "./rules.ts";
import { NotFound } from "../errors.ts";

export interface PlayerRecord {
  id: number;
  address: string;
  name: string;
  bot: boolean;
}

/**
 * One move of a player, as the app and the bots send it: its shape is
 * declared once, in packages/core (server.ts), for the app, the server and
 * the bots. Several moves sent together apply all or none.
 */
export type { Move };

/** What the chain said about a recorded match: whether it was ranked, and the rating change and experience of each seat. */
export interface Recorded {
  ranked: boolean;
  eloDeltas: number[];
  xp: number[];
}

/** A match as saved: its state, and the journal of its moves that Games keeps apart in memory. */
export type SavedMatch = M.MatchState & { journal?: string[] };

/** Everything the referee saves. */
export interface SavedGames {
  nextMatchId: number;
  nextPlayerId: number;
  players: PlayerRecord[];
  matches: SavedMatch[];
  /** Settled matches whose result goes on chain and is not there yet, oldest first. */
  unrecorded: number[];
}

/**
 * Where the referee saves its state. `save` receives the live objects: the
 * store copies what it keeps before it returns, since the matches change
 * right after.
 */
export interface GameStore {
  load(): SavedGames | null;
  save(saved: SavedGames): void;
}

const maxOpenListed = 20;
const maxPlayerListed = 10;
/** Moves sent together at most: a batch of taps names each intruder tapped, and an attack brings up to six. */
export const maxMoves = 16;
/** Moves the journal of a match keeps at most: far more than a 15-minute match plays. */
const maxJournal = 100_000;
/** Settled and cancelled matches are forgotten after a week; their results stay on chain. */
const keepFor = 7 * 24 * 3600;

export class Games {
  private nextMatchId = 0;
  private nextPlayerId = 0;
  private players = new Map<string, PlayerRecord>(); // by address
  private matches = new Map<number, M.MatchState>();
  /**
   * The journal of each match, by id: kept out of the match state, which is
   * copied on every move and every read, while a journal holds up to
   * maxJournal lines.
   */
  private journals = new Map<number, string[]>();
  private unrecorded: number[] = [];
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  /** Called once for every match settled, before its result goes to the chain: Settlement (progress/settlement.ts) counts it there. */
  onSettle: ((m: M.MatchState) => void) | null = null;
  /** Called when a lobby fills: the server notes then each seat's player on chain (freezeChainId). */
  onFull: ((m: M.MatchState) => void) | null = null;
  /**
   * The home of a key (homes.ts): every key of a player has the same home,
   * so that a player plays one match at a time on all their devices.
   * Without it, each key is its own home.
   */
  homeOf: (address: string) => string = (address) => address;
  /** What a player brings into a match from the shop: the skins and decorations they wear and the emotes they own. */
  seatExtras: ((address: string) => { skins?: Skins; decorations?: Decorations; emotesOwned?: number[] }) | null = null;
  /** A player's level, which unlocks races and heroes; every level is open without it. */
  levelOf: (address: string) => number = () => Number.MAX_SAFE_INTEGER;

  constructor(
    private readonly store: GameStore,
    readonly clock: () => number = () => Math.floor(Date.now() / 1000),
  ) {
    const saved = store.load();
    if (!saved) return;
    this.nextMatchId = saved.nextMatchId;
    this.nextPlayerId = saved.nextPlayerId;
    for (const p of saved.players) this.players.set(p.address, p);
    for (const { journal, ...m } of saved.matches) {
      // Former saves name the team that surrendered forfeitTeam.
      m.surrenderTeam ??= (m as { forfeitTeam?: number }).forfeitTeam ?? -1;
      this.matches.set(m.id, m);
      if (journal) this.journals.set(m.id, journal);
    }
    this.unrecorded = saved.unrecorded;
  }

  // ── Players ──

  /** The player of an address, created on its first visit. */
  player(address: string, bot = false, name = ""): PlayerRecord {
    let p = this.players.get(address);
    if (!p) {
      p = { id: ++this.nextPlayerId, address, name, bot };
      this.players.set(address, p);
      this.changed();
    }
    return p;
  }

  playerOf(address: string): PlayerRecord | null {
    return this.players.get(address) ?? null;
  }

  // ── Lobby ──

  /** A player about to take a seat. Bots play every race and hero; players what their level unlocked. */
  private joiner(address: string, race: Race, chainId?: number): M.Joiner {
    const p = this.player(address);
    const level = p.bot ? Number.MAX_SAFE_INTEGER : this.levelOf(address);
    const locked = raceLocked(level, race);
    if (locked) throw new M.GameError(locked);
    const extras = p.bot ? null : (this.seatExtras?.(address) ?? null);
    return {
      address,
      playerId: p.id,
      name: p.name,
      race,
      bot: p.bot,
      heroLocks: heroLocks(level),
      ...(extras ?? {}),
      ...(chainId !== undefined ? { chainId } : {}),
    };
  }

  create(address: string, format: Format, length: Length, race: Race, chainId?: number): number {
    if (!offeredLengths.includes(length)) throw new M.GameError("matches last 3 or 5 minutes for now");
    this.freeFor(address);
    const m = M.newMatch(this.nextMatchId + 1, format, length, this.clock(), this.joiner(address, race, chainId));
    this.nextMatchId = m.id;
    this.matches.set(m.id, m);
    this.changed();
    return m.id;
  }

  /**
   * Sends the result of a match to the chain once settled: the queue seated
   * only ranked players in it. The chain keeps only these matches,
   * the ones that change the ratings.
   */
  markOnChain(id: number) {
    this.match(id).onChain = true;
    this.changed();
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
    if (invite.to.length === 0 || invite.to.length >= seatsOf(format))
      throw new M.GameError("invite one friend, or up to three in a 2v2");
    const id = this.create(address, format, length, race, invite.from);
    const m = this.match(id);
    m.invite = { ...invite, team: format === Format.Teams && invite.to.length === 1 ? 0 : 1, declined: [] };
    // Three friends in a 2v2: one joins the inviter, two the other team; they pick their team when they join.
    if (invite.to.length > 1) m.invite.team = -1;
    this.changed();
    return id;
  }

  /** The invites waiting for a player of the chain: lobbies of friends they may join and did not answer. */
  invitesFor(chainId: number): FriendInvite[] {
    const t = this.clock();
    const out: FriendInvite[] = [];
    for (const m of this.matches.values()) {
      const inv = m.invite;
      if (!inv || M.status(m, t) !== "lobby" || !inv.to.includes(chainId) || inv.declined.includes(chainId)) continue;
      if (m.seats.some((s) => s.chainId === chainId)) continue;
      out.push({
        matchId: m.id,
        from: inv.from,
        fromName: inv.fromName,
        format: m.format,
        length: m.length,
        lobbyDeadline: m.lobbyDeadline,
      });
    }
    return out;
  }

  /** A friend says no to an invite. */
  declineInvite(id: number, chainId: number) {
    M.declineInvite(this.match(id), chainId, this.clock());
    this.changed();
  }

  /** A story level for one player, waiting for its bot: never listed among the open lobbies, never recorded on chain. */
  createLevel(address: string, race: Race, def: LevelDef): number {
    this.freeFor(address);
    const m = M.newLevelMatch(this.nextMatchId + 1, this.clock(), this.joiner(address, race), def);
    this.nextMatchId = m.id;
    this.matches.set(m.id, m);
    this.changed();
    return m.id;
  }

  /** Seats a player; `chainId`, their number on chain, opens a match only for friends to the ones invited. */
  join(id: number, address: string, race: Race, team = -1, chainId?: number) {
    const m = this.match(id);
    if (!M.seatOf(m, address)) this.freeFor(address, id);
    M.join(m, this.joiner(address, race, chainId), team, this.clock());
    this.changed();
    if (M.full(m) && !m.level) this.onFull?.(m);
  }

  /**
   * One match at a time per player: a player who
   * takes a seat leaves the lobbies they wait in, and cannot take one while
   * a match of theirs starts or runs. Bots play several matches at once.
   */
  private freeFor(address: string, except?: number) {
    if (this.player(address).bot) return;
    const home = this.homeOf(address);
    const t = this.clock();
    for (const m of this.matches.values()) {
      if (m.id === except) continue;
      const matchStatus = M.status(m, t);
      if (matchStatus !== "lobby" && matchStatus !== "starting" && matchStatus !== "running") continue;
      for (const s of [...m.seats]) {
        if (s.bot || this.homeOf(s.address) !== home) continue;
        if (matchStatus !== "lobby") throw new M.GameError("you are playing a match already: finish it first");
        M.leave(m, s.address, t);
        this.changed();
      }
    }
  }

  /** Whether a player has a match that starts or runs, on any of their keys. */
  busy(address: string): boolean {
    const home = this.homeOf(address);
    const t = this.clock();
    for (const m of this.matches.values()) {
      const matchStatus = M.status(m, t);
      const playing = matchStatus === "starting" || matchStatus === "running";
      if (playing && m.seats.some((s) => !s.bot && this.homeOf(s.address) === home)) return true;
    }
    return false;
  }

  /**
   * Seconds before "Find a player" takes a player again, on any of their
   * keys: RankedLeaveWait after they gave up a ranked match; 0 when
   * they may queue now.
   */
  queueWait(address: string): number {
    const home = this.homeOf(address);
    const t = this.clock();
    let until = 0;
    for (const m of this.matches.values()) {
      if (!m.onChain) continue;
      for (const s of m.seats) {
        if (s.bot || s.surrenderedAt === undefined || this.homeOf(s.address) !== home) continue;
        until = Math.max(until, s.surrenderedAt + RankedLeaveWait);
      }
    }
    return Math.max(0, until - t);
  }

  changeRace(id: number, address: string, race: Race) {
    const locked = this.player(address).bot ? null : raceLocked(this.levelOf(address), race);
    if (locked) throw new M.GameError(locked);
    M.changeRace(this.match(id), address, race, this.clock());
    this.changed();
  }

  leave(id: number, address: string) {
    M.leave(this.match(id), address, this.clock());
    this.changed();
  }

  // ── Play ──

  /**
   * Applies a player's moves in order, all or none. Returns what each move
   * gave: the gems credited for a "mine", received for a "send" (or carried
   * by a convoy, shown by a fake one), the taps that counted for a "chase"
   * or a "troll", 0 for the others.
   */
  play(id: number, address: string, moves: Move[]): number[] {
    if (!Array.isArray(moves) || moves.length === 0 || moves.length > maxMoves) {
      throw new M.GameError(`send 1 to ${maxMoves} moves`);
    }
    const m = this.match(id);
    const backup = structuredClone(m);
    const t = this.clock();
    try {
      const out = moves.map((move) => applyMove(m, address, move, t));
      // The journal of the match: every move applied, in order; its sha256 goes to the chain with the result.
      const seat = m.seats.findIndex((s) => s.address === address);
      const journal = this.journals.get(id) ?? [];
      this.journals.set(id, journal);
      for (const move of moves)
        if (move.kind !== "emote" && journal.length < maxJournal) journal.push(`${t} ${seat} ${JSON.stringify(move)}`);
      this.changed();
      return out;
    } catch (err) {
      this.matches.set(id, backup);
      throw err;
    }
  }

  // ── Reads ──

  match(id: number): M.MatchState {
    const m = this.matches.get(id);
    if (!m) throw new NotFound("unknown match");
    return m;
  }

  /** The journal of a settled match, to check its proof; null before the settlement, while it would tell secrets. */
  journal(id: number): { proof: string; lines: string[] } | null {
    const m = this.match(id);
    if (!m.settled) return null;
    return { proof: m.proof ?? "", lines: [...(this.journals.get(id) ?? [])] };
  }

  /** The match as everyone sees it: a player sees the same as the others, races aside while the lobby is open. */
  view(id: number): MatchView {
    const view = M.view(this.match(id), this.clock());
    if (view.summary) view.recorded = !this.unrecorded.includes(id);
    return view;
  }

  /** Open lobbies, oldest first. */
  openMatches(): OpenMatch[] {
    const t = this.clock();
    const out: OpenMatch[] = [];
    for (const m of this.matches.values()) {
      if (M.status(m, t) !== "lobby" || m.level || m.invite) continue;
      out.push(M.openMatchView(m));
      if (out.length >= maxOpenListed) break;
    }
    return out;
  }

  /** The latest matches of a player, newest first. */
  playerMatches(playerId: number): PlayerMatch[] {
    const t = this.clock();
    const out: PlayerMatch[] = [];
    const ids = [...this.matches.keys()].sort((a, b) => b - a);
    for (const id of ids) {
      const m = this.matches.get(id)!;
      if (!m.seats.some((s) => s.playerId === playerId)) continue;
      out.push({ id, format: m.format, length: m.length, status: M.status(m, t) });
      if (out.length >= maxPlayerListed) break;
    }
    return out;
  }

  /** The match a player plays now, started and not over, with when it ends; null when none. */
  playingNow(address: string): { id: number; endAt: number } | null {
    const t = this.clock();
    for (const m of this.matches.values()) {
      const matchStatus = M.status(m, t);
      if ((matchStatus === "starting" || matchStatus === "running") && M.seatOf(m, address))
        return { id: m.id, endAt: M.end(m) };
    }
    return null;
  }

  /**
   * Notes the player on chain of a seat, once the lobby is full: the result
   * goes to that player even if the key leaves it during the match.
   * Does nothing for a seat that has one already.
   */
  freezeChainId(id: number, address: string, chainId: number) {
    const s = this.matches.get(id)?.seats.find((seat) => seat.address === address);
    if (!s || s.bot || s.chainId !== undefined) return;
    s.chainId = chainId;
    this.changed();
  }

  /**
   * Whether a key sits in a match whose result is not on chain yet: until
   * then, it must keep its player, so that a loser cannot move their result
   * to another account.
   */
  inMatch(address: string): boolean {
    if (this.activeMatchesOf(address).length > 0) return true;
    return this.toRecord().some((m) => !!M.seatOf(m, address));
  }

  /** The matches a player is seated in that are not over: what the bots play. */
  activeMatchesOf(address: string): number[] {
    const t = this.clock();
    const out: number[] = [];
    for (const m of this.matches.values()) {
      const matchStatus = M.status(m, t);
      if (matchStatus === "settled" || matchStatus === "cancelled") continue;
      if (M.seatOf(m, address)) out.push(m.id);
    }
    return out;
  }

  // ── Settlement and results ──

  /** Settles every match whose last mined gems can no longer arrive, and forgets old ones. Returns the ids settled. */
  sweep(): number[] {
    const t = this.clock();
    const settled: number[] = [];
    for (const m of this.matches.values()) {
      const matchStatus = M.status(m, t);
      if (matchStatus === "ended" && t >= M.settleableAt(m)) {
        M.settle(m, t, this.journals.get(m.id));
        // Only a match of ranked players found by the queue goes on chain,
        // and it is queued first, so that a failing hook cannot keep
        // its result off the chain.
        const toChain = m.onChain && !m.level && m.seats.every((s) => !s.bot);
        if (toChain) this.unrecorded.push(m.id);
        try {
          this.onSettle?.(m);
        } catch (err) {
          // The match stays settled and the server keeps running; only what the hook adds for it is lost.
          console.error(`settling #${m.id}:`, err);
        }
        // The others stay here: their experience is final at once, and
        // reaches the chain with the player's next result there.
        if (!toChain && !m.level) for (const [seat, p] of (m.summary ?? []).entries()) p.xp = m.seats[seat]!.xp ?? 0;
        settled.push(m.id);
      }
      const over = matchStatus === "settled" || matchStatus === "cancelled";
      const since = m.settled ? M.end(m) : m.lobbyDeadline;
      if (over && t - since > keepFor && !this.unrecorded.includes(m.id)) {
        this.matches.delete(m.id);
        this.journals.delete(m.id);
      }
    }
    if (settled.length > 0) this.changed();
    return settled;
  }

  /** The settled matches whose result goes on chain and is not there yet, oldest first. */
  toRecord(): M.MatchState[] {
    return this.unrecorded.map((id) => this.matches.get(id)).filter((m): m is M.MatchState => !!m);
  }

  /** Notes that a match's result is on chain, with the ratings the chain computed. */
  recorded(id: number, result: Recorded) {
    this.unrecorded = this.unrecorded.filter((other) => other !== id);
    const m = this.matches.get(id);
    if (m) {
      m.ranked = result.ranked;
      for (const [seat, p] of (m.summary ?? []).entries()) {
        p.eloDelta = result.eloDeltas[seat] ?? 0;
        p.xp = result.xp[seat] ?? 0;
      }
    }
    this.changed();
  }

  // ── Saving ──

  private changed() {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => this.flush(), 500);
    this.saveTimer.unref?.();
  }

  /** Writes the state now. */
  flush() {
    if (this.saveTimer) clearTimeout(this.saveTimer);
    this.saveTimer = null;
    const matches: SavedMatch[] = [];
    for (const m of this.matches.values()) {
      const journal = this.journals.get(m.id);
      matches.push(journal ? { ...m, journal } : m);
    }
    this.store.save({
      nextMatchId: this.nextMatchId,
      nextPlayerId: this.nextPlayerId,
      players: [...this.players.values()],
      matches,
      unrecorded: this.unrecorded,
    });
  }
}

/** A number sent in a move; anything else becomes NaN, which the rules refuse. */
const int = (x: unknown) => (typeof x === "number" ? x : Number.NaN);

/** Applies one move of a player to the match; returns what it gave (see Games.play). */
function applyMove(m: M.MatchState, address: string, move: Move, t: number): number {
  switch (move?.kind) {
    case "mine":
      return M.mine(m, address, int(move.gems), t);
    case "build":
      M.build(m, address, int(move.building), t);
      return 0;
    case "upgrade":
      M.upgrade(m, address, int(move.upgrade), t);
      return 0;
    case "craft":
      M.craft(m, address, int(move.craft), t);
      return 0;
    case "boost":
      M.boost(m, address, int(move.boost), t);
      return 0;
    case "attack":
      M.attack(m, address, int(move.target), int(move.attack), t, move.setting === undefined ? 0 : int(move.setting));
      return 0;
    case "chase":
      return M.chase(m, address, int(move.attack), int(move.intruder), int(move.hits), t);
    case "send":
      if (move.decoy === true) return M.decoy(m, address, int(move.to), int(move.gems), t);
      return M.send(m, address, int(move.to), int(move.gems), t, move.convoy === true);
    case "intercept":
      M.intercept(m, address, int(move.convoy), t);
      return 0;
    case "troll":
      return M.hitTroll(m, address, int(move.hits), t);
    case "emote":
      M.emote(m, address, int(move.emote), t);
      return 0;
    case "hire":
      M.hireHero(m, address, int(move.hero), t);
      return 0;
    case "levelUp":
      M.levelUpHero(m, address, int(move.hero), t);
      return 0;
    case "path":
      M.choosePath(m, address, int(move.fork), int(move.path), t);
      return 0;
    case "useHero":
      M.useHero(m, address, int(move.hero), int(move.target ?? -1), t);
      return 0;
    case "surrender":
      M.surrender(m, address, t);
      return 0;
    default:
      throw new M.GameError("unknown move");
  }
}

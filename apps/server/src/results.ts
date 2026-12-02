// Writes on chain the result of every ranked match, the only ones that go
// there: a match of "Find a player" between ranked
// players, without a bot. Who played, who won, the scores, the experience
// the server counted, and the ratings (the realm clickerwars/v1 applies the
// Elo). One transaction per match, paid by the server key. A player is on
// chain when they signed in, with a wallet or by email; guests and bots stay
// off chain, and a result with nobody on chain writes nothing. The key
// of an email account the chain does not know yet is bound to the account's
// player in the result's transaction: signing in wrote nothing on chain.
// The experience a player gained off chain since their last result
// there (as a guest, against bots, with friends) goes with it (CarryXP).
//
// A result that fails to go out is tried again later, with a growing delay:
// the match is safe in the server's store until the chain has it. One that
// ran out of gas is tried again with twice the gas, then four times.

import { qevalString, type ChainReader, type KeySigner, type RealmCall } from "@clickerwars/core";
import type { PendingKey } from "./accounts.ts";
import type { Games, Recorded } from "./game/games.ts";
import { end, type MatchState } from "./game/match.ts";

export interface RecorderDeps {
  games: Games;
  reader: ChainReader;
  signer: KeySigner;
  /** The gas asked to record a match: a 2v2 needs more than a 1v1. */
  gasWanted: (m: MatchState) => number;
  /** Called once a match's result is on chain, with its seats' addresses and their player numbers on chain: their levels changed. */
  onRecorded?: (addresses: string[], chainPlayerIds: number[]) => void;
  /** The email accounts: their keys the chain does not know yet, bound with the result. */
  accounts?: { pendingOf(address: string): PendingKey | null; bound(address: string, playerId: number): void };
  /** The homes of the keys (progression.ts): the experience gained off chain goes with a player's next result on chain, once for their home. */
  carry?: { homeOf(address: string): string };
}

export class ResultRecorder {
  private retryAt = new Map<number, { at: number; tries: number }>();
  /** How many times the gas of a match was doubled after running out. */
  private moreGas = new Map<number, number>();
  private running = false;

  constructor(private readonly deps: RecorderDeps) {}

  /** Sends the results not on chain yet, oldest first, one transaction each. */
  async run(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const m of this.deps.games.toRecord()) {
        const wait = this.retryAt.get(m.id);
        if (wait && Date.now() < wait.at) continue;
        try {
          await this.record(m);
          this.retryAt.delete(m.id);
          this.moreGas.delete(m.id);
        } catch (err) {
          if (err instanceof Error && /out of gas/i.test(err.message)) this.moreGas.set(m.id, Math.min(2, (this.moreGas.get(m.id) ?? 0) + 1));
          const tries = (wait?.tries ?? 0) + 1;
          const delay = Math.min(600_000, 10_000 * 2 ** (tries - 1));
          this.retryAt.set(m.id, { at: Date.now() + delay, tries });
          console.warn(`result of match ${m.id} not on chain yet (try ${tries}): ${err instanceof Error ? err.message : err}`);
          if (isUnreachable(err)) break; // the chain is down: the others would fail too
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async record(m: MatchState) {
    const { reader, signer, games } = this.deps;
    const { gamePath, playersPath } = reader.config;
    const pendingOf = (s: MatchState["seats"][number]) => (s.bot ? null : (this.deps.accounts?.pendingOf(s.address) ?? null));
    // A new account (no player yet) with two keys in this match: its player
    // is made first, with one key, so that both keys join the same player.
    const seen = new Set<string>();
    for (const s of m.seats) {
      const p = pendingOf(s);
      if (!p || p.playerId !== 0) continue;
      if (!seen.has(p.email)) {
        seen.add(p.email);
        continue;
      }
      const first = m.seats.find((x) => pendingOf(x)?.email === p.email)!.address;
      await signer.callMany(
        playersPath,
        [
          { func: "MarkGuest", args: [first] },
          { func: "BindAddress", args: ["0", first] },
        ],
        { simulate: true },
      );
      const id = await reader.playerIdOf(first);
      if (id !== null) this.deps.accounts?.bound(first, id);
    }
    const pending = m.seats.map(pendingOf);
    // A seat is on chain when its player signed in: a wallet's key the chain
    // knows, or an email account's key. Guests and bots stay off chain. A
    // seat whose player was noted when the lobby filled (chainId) goes to
    // that player, as "#id", if its key left the player since.
    const onChain: boolean[] = [];
    const known: boolean[] = [];
    const ids: number[] = [];
    const who: string[] = [];
    for (const [i, s] of m.seats.entries()) {
      const now = s.bot ? null : await reader.playerIdOf(s.address);
      known.push(now !== null);
      ids.push(now ?? pending[i]?.playerId ?? 0);
      onChain.push(now !== null || (!s.bot && (pending[i] !== null || s.chainId !== undefined)));
      if (!onChain[i]) who.push(s.bot ? "bot" : "guest");
      else if (s.chainId !== undefined && now !== s.chainId && !(pending[i] && pending[i]!.playerId === s.chainId)) who.push(`#${s.chainId}`);
      else who.push(s.address);
    }
    if (!onChain.some(Boolean)) {
      games.recorded(m.id, { ranked: false, eloDeltas: m.seats.map(() => 0), xp: m.seats.map((s) => s.xp ?? 0) });
      return;
    }
    const calls: RealmCall[] = [];
    for (const [i, s] of m.seats.entries()) {
      const p = pending[i];
      // A key of an email account: bind it to the account's player, made by BindAddress(0, …) for a new account.
      if (p && !known[i] && who[i] === s.address) calls.push({ pkgPath: playersPath, func: "MarkGuest", args: [s.address] }, { pkgPath: playersPath, func: "BindAddress", args: [String(p.playerId), s.address] });
    }
    // The experience a player gained off chain since their last result there
    // goes first, so that the realm checks the level they have: what
    // the server counted before this match, less what earlier results not on
    // chain yet will bring (one may have failed), less what the chain has.
    const queued = games.toRecord();
    const earlier = queued.slice(0, Math.max(0, queued.findIndex((x) => x.id === m.id))).flatMap((x) => x.seats);
    const homes = new Set<string>();
    for (const [i, s] of m.seats.entries()) {
      const home = this.deps.carry?.homeOf(s.address);
      if (who[i] !== s.address || home === undefined || homes.has(home)) continue;
      homes.add(home);
      const waiting = earlier.filter((x) => !x.bot && this.deps.carry!.homeOf(x.address) === home).reduce((n, x) => n + (x.xp ?? 0), 0);
      const xp = (s.xpBefore ?? 0) - waiting - (ids[i] ? await chainXP(reader, ids[i]!) : 0);
      if (xp > 0) calls.push({ func: "CarryXP", args: [s.address, String(xp)] });
    }
    calls.push({ func: "RecordMatch", args: recordArgs(m, who) });
    try {
      const gasWanted = this.deps.gasWanted(m) * 2 ** (this.moreGas.get(m.id) ?? 0);
      const res = await signer.callMany(gamePath, calls, { gasWanted, simulate: true });
      console.log(`result of match ${m.id} on chain at height ${res.height} (${res.gasUsed} gas)`);
    } catch (err) {
      if (!(err instanceof Error && err.message.includes("already recorded"))) throw err;
    }
    const back = await this.readBack(m.id, m.seats.length);
    // Keys bound with this result are no longer pending.
    pending.forEach((p, i) => {
      if (p && back.playerIds[i]) this.deps.accounts?.bound(m.seats[i]!.address, back.playerIds[i]!);
    });
    // The experience is the server's count; a guest's or a bot's seat has none on chain.
    games.recorded(m.id, { ranked: back.ranked, eloDeltas: back.eloDeltas, xp: m.seats.map((s) => s.xp ?? 0) });
    this.deps.onRecorded?.(
      m.seats.map((s) => s.address),
      back.playerIds,
    );
  }

  private async readBack(id: number, seats: number): Promise<Recorded & { playerIds: number[] }> {
    let raw: string;
    try {
      raw = qevalString(await this.deps.reader.qeval(this.deps.reader.config.gamePath, `ResultJSON(${id})`));
    } catch (err) {
      // The realm keeps the last 50 results: one recorded long ago is only in its event.
      if (!(err instanceof Error && err.message.includes("results are kept"))) throw err;
      return { ranked: false, eloDeltas: Array(seats).fill(0), xp: Array(seats).fill(0), playerIds: [] };
    }
    const r = JSON.parse(raw) as { ranked: boolean; players: Array<{ playerId: number; eloDelta: number; xp: number }> };
    return { ranked: r.ranked, eloDeltas: r.players.map((p) => p.eloDelta), xp: r.players.map((p) => p.xp), playerIds: r.players.map((p) => p.playerId) };
  }
}

/** The experience the chain has for a player (ProfileJSON in clickerwars/v1). */
export async function chainXP(reader: ChainReader, playerId: number): Promise<number> {
  const p = JSON.parse(qevalString(await reader.qeval(reader.config.gamePath, `ProfileJSON(${playerId})`))) as { xp: number };
  return p.xp;
}

/**
 * The arguments of RecordMatch: id, format, length, winner, forfeitTeam,
 * startAt, endedAt, the seats, then the proof: the sha256 of the match's
 * journal of moves, in hex. The seats follow each other in seat order, each
 * as six fields: the address ("guest" or "bot" for a seat off chain, "#id"
 * for the player noted when the lobby filled, when the key left it), the
 * team, the race, the score and the gems produced, in milli-gems, and the
 * experience the server counted. Each field is its length, as one character
 * ('0' plus the length), then its value: the realm reads it without
 * searching for a separator, which costs gas on chain for every character.
 */
export function recordArgs(m: MatchState, who: string[] = m.seats.map((s) => (s.bot ? "bot" : s.address))): string[] {
  const seats = m.seats
    .map((s, i) => {
      const off = who[i] === "guest" || who[i] === "bot";
      return [who[i], s.team, s.race, s.stock, s.produced, off ? 0 : (s.xp ?? 0)].map((v) => field(String(v))).join("");
    })
    .join("");
  return [String(m.id), String(m.format), String(m.length), String(m.winner), String(m.forfeitTeam), String(m.startAt), String(end(m)), seats, m.proof ?? ""];
}

/** A field of the seats of RecordMatch: its length, as '0' plus the length, then its value. */
export function field(value: string): string {
  if (value.length > 74) throw new Error(`a field of a result is too long: ${value}`);
  return String.fromCharCode(48 + value.length) + value;
}

function isUnreachable(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /ECONNREFUSED|fetch failed|ENOTFOUND|socket hang up|node answered 5/.test(message);
}

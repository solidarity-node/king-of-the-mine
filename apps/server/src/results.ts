// Writes the result of every settled match with a player on chain: who
// played, who won, the scores, the experience the server counted, and the
// ratings (the realm clickerwars/v1 applies the Elo). One transaction per
// match, paid by the server key. A player is on chain when they signed in,
// with a wallet or by email; guests and bots stay off chain, so a match of guests and bots only writes nothing. The key
// of an email account the chain does not know yet is bound to the account's
// player in the result's transaction: signing in wrote nothing on chain.
// At a player's first result on chain, the experience they gained
// before, as a guest, goes with it (CarryXP).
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
  /** The experience gained off chain, to carry at a player's first result on chain (progression.ts). */
  carry?: { homeOf(address: string): string; toCarry(address: string, xpBefore: number): number; carried(address: string): void };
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
    // knows, or an email account's key. Guests and bots stay off chain.
    const onChain: boolean[] = [];
    const known: boolean[] = [];
    for (const [i, s] of m.seats.entries()) {
      known.push(!s.bot && (await reader.playerIdOf(s.address)) !== null);
      onChain.push(known[i]! || (!s.bot && pending[i] !== null));
    }
    if (!onChain.some(Boolean)) {
      games.recorded(m.id, { ranked: false, eloDeltas: m.seats.map(() => 0), xp: m.seats.map((s) => s.xp ?? 0) });
      return;
    }
    const calls: RealmCall[] = [];
    for (const [i, s] of m.seats.entries()) {
      const p = pending[i];
      // A key of an email account: bind it to the account's player, made by BindAddress(0, …) for a new account.
      if (p && !known[i]) calls.push({ pkgPath: playersPath, func: "MarkGuest", args: [s.address] }, { pkgPath: playersPath, func: "BindAddress", args: [String(p.playerId), s.address] });
    }
    const carried: string[] = [];
    const homes = new Set<string>();
    for (const [i, s] of m.seats.entries()) {
      const home = this.deps.carry?.homeOf(s.address);
      if (!onChain[i] || home === undefined || homes.has(home)) continue;
      homes.add(home);
      const xp = this.deps.carry!.toCarry(s.address, s.xpBefore ?? 0);
      if (xp > 0) calls.push({ func: "CarryXP", args: [s.address, String(xp)] });
      carried.push(s.address);
    }
    calls.push({ func: "RecordMatch", args: recordArgs(m, onChain) });
    try {
      const gasWanted = this.deps.gasWanted(m) * 2 ** (this.moreGas.get(m.id) ?? 0);
      const res = await signer.callMany(gamePath, calls, { gasWanted, simulate: true });
      console.log(`result of match ${m.id} on chain at height ${res.height} (${res.gasUsed} gas)`);
    } catch (err) {
      if (!(err instanceof Error && err.message.includes("already recorded"))) throw err;
    }
    for (const a of carried) this.deps.carry?.carried(a);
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

/**
 * The arguments of RecordMatch: id, format, length, winner, forfeitTeam,
 * startAt, endedAt, the seats, then the proof: the sha256 of the match's
 * journal of moves, in hex. The seats follow each other in seat order, each
 * as six fields: the address ("guest" or "bot" for a seat off chain), the
 * team, the race, the score and the gems produced, in milli-gems, and the
 * experience the server counted. Each field is its length, as one character
 * ('0' plus the length), then its value: the realm reads it without
 * searching for a separator, which costs gas on chain for every character.
 */
export function recordArgs(m: MatchState, onChain: boolean[] = m.seats.map((s) => !s.bot)): string[] {
  const seats = m.seats
    .map((s, i) => {
      const who = onChain[i] ? s.address : s.bot ? "bot" : "guest";
      return [who, s.team, s.race, s.stock, s.produced, onChain[i] ? (s.xp ?? 0) : 0].map((v) => field(String(v))).join("");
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

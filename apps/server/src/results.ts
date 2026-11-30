// Writes the result of every settled match to the chain: who played, who won,
// the scores, and the ratings (the realm clickerwars/v1 applies the Elo).
// One transaction per match, paid by the server key. Addresses the chain has
// never seen are marked first, in the same transaction, as guests or bots:
// a guest or a bot is never ranked. The key of an
// email account the chain does not know yet is bound to the account's player
// in that same transaction: signing in wrote nothing on chain.
//
// A result that fails to go out is tried again later, with a growing delay:
// the match is safe in the server's store until the chain has it. One that
// ran out of gas is tried again with twice the gas, then four times.

import { qevalString, qevalValues, type ChainReader, type KeySigner, type RealmCall } from "@clickerwars/core";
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
}

const unmarked = "0";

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
      await signer.callMany(playersPath, [
        { func: "MarkGuest", args: [first] },
        { func: "BindAddress", args: ["0", first] },
      ]);
      const id = await reader.playerIdOf(first);
      if (id !== null) this.deps.accounts?.bound(first, id);
    }
    const calls: RealmCall[] = [];
    const pending = m.seats.map(pendingOf);
    for (const [i, s] of m.seats.entries()) {
      if ((await reader.playerIdOf(s.address)) !== null) continue;
      const p = pending[i];
      if (p) {
        // A key of an email account: bind it to the account's player, made by BindAddress(0, …) for a new account.
        calls.push({ pkgPath: playersPath, func: "MarkGuest", args: [s.address] }, { pkgPath: playersPath, func: "BindAddress", args: [String(p.playerId), s.address] });
        continue;
      }
      const mark = qevalValues(await reader.qeval(playersPath, `MarkOf("${s.address}")`))[0]?.[0];
      if (mark === unmarked) calls.push({ pkgPath: playersPath, func: s.bot ? "MarkBot" : "MarkGuest", args: [s.address] });
    }
    calls.push({ func: "RecordMatch", args: recordArgs(m) });
    try {
      const gasWanted = this.deps.gasWanted(m) * 2 ** (this.moreGas.get(m.id) ?? 0);
      const res = await signer.callMany(gamePath, calls, { gasWanted });
      console.log(`result of match ${m.id} on chain at height ${res.height} (${res.gasUsed} gas)`);
    } catch (err) {
      if (!(err instanceof Error && err.message.includes("already recorded"))) throw err;
    }
    const back = await this.readBack(m.id, m.seats.length);
    // Keys bound with this result are no longer pending.
    pending.forEach((p, i) => {
      if (p && back.playerIds[i]) this.deps.accounts?.bound(m.seats[i]!.address, back.playerIds[i]!);
    });
    games.recorded(m.id, back);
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
 * startAt, endedAt, then the seats in seat order, separated by ";", each as
 * "address,team,race,score,produced,bonusXP" (bonusXP: the experience of the
 * player's challenges), then the proof: the sha256 of the match's
 * journal of moves, in hex.
 */
export function recordArgs(m: MatchState): string[] {
  const seats = m.seats.map((s) => [s.address, s.team, s.race, s.stock, s.produced, s.bonusXP ?? 0].join(",")).join(";");
  return [String(m.id), String(m.format), String(m.length), String(m.winner), String(m.forfeitTeam), String(m.startAt), String(end(m)), seats, m.proof ?? ""];
}

function isUnreachable(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err);
  return /ECONNREFUSED|fetch failed|ENOTFOUND|socket hang up|node answered 5/.test(message);
}

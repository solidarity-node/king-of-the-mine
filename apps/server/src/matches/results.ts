// Sends the chain the result of every ranked match, one transaction
// per match, paid by the server key once the chain answers, after the key's other
// transactions; game/v2 applies the Elo. Guests and bots stay off chain. The key of an
// email account the chain does not know yet is bound in the same transaction; the key
// of a wallet signed in off chain is named by its wallet, whose player the chain makes
// at its first result. The experience gained off chain goes with it (CarryXP). A result that fails is
// tried again later, with a growing delay; one that ran out of gas, with twice the gas,
// then four times.

import { messageOf, readString, type RealmCall } from "@kingofthemine/core";
import type { PendingKey } from "../accounts/accounts.ts";
import type { ChainReads, KeyQueue, RealmSigner } from "../chain/serverKey.ts";
import type { Games, Recorded } from "../game/games.ts";
import { endOf, type MatchState, type SeatState } from "../game/match.ts";
import { xpToCarry } from "../players/xpCarry.ts";
import { arrayOf, isBoolean, isNumber, objectOf, parseJson } from "../shape.ts";

export interface RecorderDeps {
  games: Games;
  reader: ChainReads;
  /** The server key: it signs the results, after its other transactions, once the chain answers. */
  serverKey: KeyQueue;
  /** The gas asked to record a match: a 2v2 needs more than a 1v1. */
  gasWanted: (match: MatchState) => number;
  /** Called once a match's result is on chain, with its seats' addresses and their players on chain: their levels changed. */
  onRecorded?: (addresses: string[], chainPlayerIds: number[]) => void;
  /** The email accounts: their keys the chain does not know yet, bound with the result. */
  accounts?: { pendingOf(address: string): PendingKey | null; bound(address: string, chainPlayerId: number): void };
  /** The homes of the keys (profiles.ts): the experience gained off chain goes with a player's next result on chain, once for their home. */
  carry?: { homeOf(address: string): string };
}

/** What the server reads of the realm's ResultJSON. */
const isResult = objectOf({
  ranked: isBoolean,
  players: arrayOf(objectOf({ playerId: isNumber, eloDelta: isNumber, xp: isNumber })),
});

/** Who a seat of a match is for the chain. */
interface SeatIdentity {
  /** The account of a key the chain does not know yet, or null. */
  pending: PendingKey | null;
  /** The address the chain knows the seat by: its key's, or its wallet's for a key of a wallet. */
  address: string;
  /** Whether the chain knows the seat's key, or its wallet. */
  known: boolean;
  /** The seat's player on chain: its key's, else its account's; 0 when it has none yet. */
  chainPlayerId: number;
  /** Whether the seat's player signed in: a wallet's key, or an email account's key. Guests and bots stay off chain. */
  onChain: boolean;
  /** The seat as RecordMatch names it (recordArgs): its address, "guest" or "bot" off chain, "#id" for the player noted when the lobby filled when its key left that player since. */
  who: string;
}

export class ResultRecorder {
  private retryAt = new Map<number, { at: number; tries: number }>();
  /** How many times the gas of a match was doubled after running out. */
  private moreGas = new Map<number, number>();
  private running = false;

  constructor(private readonly deps: RecorderDeps) {}

  /** Sends the results not on chain yet; nothing until the chain answers. */
  async send(): Promise<void> {
    if (!this.deps.serverKey.connected) return;
    await this.deps.serverKey.send("Record results", (signer) => this.run(signer));
  }

  /** Sends the results not on chain yet, oldest first, one transaction each. */
  private async run(signer: RealmSigner): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      for (const match of this.deps.games.toRecord()) {
        const wait = this.retryAt.get(match.id);
        if (wait && Date.now() < wait.at) continue;
        try {
          await this.record(match, signer);
          this.retryAt.delete(match.id);
          this.moreGas.delete(match.id);
        } catch (err) {
          if (/out of gas/i.test(messageOf(err))) {
            this.moreGas.set(match.id, Math.min(2, (this.moreGas.get(match.id) ?? 0) + 1));
          }
          const tries = (wait?.tries ?? 0) + 1;
          const delay = Math.min(600_000, 10_000 * 2 ** (tries - 1));
          this.retryAt.set(match.id, { at: Date.now() + delay, tries });
          console.warn(`result of match ${match.id} not on chain yet (try ${tries}): ${messageOf(err)}`);
          if (isUnreachable(err)) break; // the chain is down: the others would fail too
        }
      }
    } finally {
      this.running = false;
    }
  }

  private async record(match: MatchState, signer: RealmSigner) {
    const { games } = this.deps;
    await this.makeNewPlayers(match, signer);
    const seats = await this.seatIdentities(match);
    if (!seats.some((seat) => seat.onChain)) {
      games.recorded(match.id, {
        ranked: false,
        eloDeltas: match.seats.map(() => 0),
        xp: match.seats.map((seat) => seat.xp ?? 0),
      });
      return;
    }
    const calls = [
      ...this.bindCalls(match, seats),
      ...(await this.carryCalls(match, seats)),
      {
        func: "RecordMatch",
        args: recordArgs(
          match,
          seats.map((seat) => seat.who),
        ),
      },
    ];
    try {
      const gasWanted = this.deps.gasWanted(match) * 2 ** (this.moreGas.get(match.id) ?? 0);
      const res = await signer.callMany(this.deps.reader.config.gamePath, calls, { gasWanted, simulate: true });
      console.log(`result of match ${match.id} on chain at height ${res.height} (${res.gasUsed} gas)`);
    } catch (err) {
      if (!messageOf(err).includes("already recorded")) throw err;
    }
    const back = await this.readBack(match.id, match.seats.length);
    // Keys bound with this result are no longer pending.
    seats.forEach(({ pending }, i) => {
      const id = back.chainPlayerIds[i];
      if (pending && id) this.deps.accounts?.bound(match.seats[i]!.address, id);
    });
    // The experience is the server's count; a guest's or a bot's seat has none on chain.
    games.recorded(match.id, {
      ranked: back.ranked,
      eloDeltas: back.eloDeltas,
      xp: match.seats.map((seat) => seat.xp ?? 0),
    });
    this.deps.onRecorded?.(
      match.seats.map((seat) => seat.address),
      back.chainPlayerIds,
    );
  }

  private pendingOf(seat: SeatState): PendingKey | null {
    return seat.bot ? null : (this.deps.accounts?.pendingOf(seat.address) ?? null);
  }

  /**
   * A new account (no player yet) with two keys in this match: its player
   * is made first, with one key, so that both keys join the same player.
   */
  private async makeNewPlayers(match: MatchState, signer: RealmSigner) {
    const { reader } = this.deps;
    const seen = new Set<string>();
    for (const seat of match.seats) {
      const pending = this.pendingOf(seat);
      if (pending?.chainPlayerId !== 0) continue;
      if (!seen.has(pending.email)) {
        seen.add(pending.email);
        continue;
      }
      const first = match.seats.find((other) => this.pendingOf(other)?.email === pending.email)!.address;
      await signer.callMany(
        reader.config.playersPath,
        [
          { func: "MarkGuest", args: [first] },
          { func: "BindAddress", args: ["0", first] },
        ],
        { simulate: true },
      );
      const id = await reader.playerIdOf(first);
      if (id !== null) this.deps.accounts?.bound(first, id);
    }
  }

  /** Who each seat is for the chain, in seat order. */
  private async seatIdentities(match: MatchState): Promise<SeatIdentity[]> {
    const out: SeatIdentity[] = [];
    for (const seat of match.seats) {
      const pending = this.pendingOf(seat);
      const address = seat.bot ? seat.address : this.deps.games.chainAddressOf(seat.address);
      const wallet = address !== seat.address; // a key of a wallet signed in off chain
      const now = seat.bot ? null : await this.deps.reader.playerIdOf(address);
      const onChain = now !== null || (!seat.bot && (pending !== null || wallet || seat.chainId !== undefined));
      let who = address;
      if (!onChain) who = seat.bot ? "bot" : "guest";
      else if (seat.chainId !== undefined && now !== seat.chainId && pending?.chainPlayerId !== seat.chainId) {
        who = `#${seat.chainId}`;
      }
      out.push({
        pending,
        address,
        known: now !== null,
        chainPlayerId: now ?? pending?.chainPlayerId ?? 0,
        onChain,
        who,
      });
    }
    return out;
  }

  /** A key of an email account: bound to the account's player, made by BindAddress(0, …) for a new account. */
  private bindCalls(match: MatchState, seats: SeatIdentity[]): RealmCall[] {
    const { playersPath } = this.deps.reader.config;
    return match.seats.flatMap((seat, i) => {
      const { pending, known, who } = seats[i]!;
      if (!pending || known || who !== seat.address) return [];
      return [
        { pkgPath: playersPath, func: "MarkGuest", args: [seat.address] },
        { pkgPath: playersPath, func: "BindAddress", args: [String(pending.chainPlayerId), seat.address] },
      ];
    });
  }

  /** The experience gained off chain, once per home: it goes first, so that the realm checks the level the player has. */
  private async carryCalls(match: MatchState, seats: SeatIdentity[]): Promise<RealmCall[]> {
    const { carry, games, reader } = this.deps;
    if (!carry) return [];
    const queued = games.toRecord();
    const earlier = queued.slice(
      0,
      Math.max(
        0,
        queued.findIndex((other) => other.id === match.id),
      ),
    );
    const calls: RealmCall[] = [];
    const homes = new Set<string>();
    for (const [i, seat] of match.seats.entries()) {
      const { address, who, chainPlayerId } = seats[i]!;
      const home = carry.homeOf(seat.address);
      if (who !== address || homes.has(home)) continue;
      homes.add(home);
      const xp = await xpToCarry(
        reader,
        (address) => carry.homeOf(address),
        { address: seat.address, counted: seat.xpBefore ?? 0, chainPlayerId },
        earlier,
      );
      if (xp > 0) calls.push({ func: "CarryXP", args: [address, String(xp)] });
    }
    return calls;
  }

  private async readBack(id: number, seats: number): Promise<Recorded & { chainPlayerIds: number[] }> {
    let result: { ranked: boolean; players: Array<{ playerId: number; eloDelta: number; xp: number }> };
    try {
      const { reader } = this.deps;
      result = parseJson(await readString(reader, reader.config.gamePath, `ResultJSON(${id})`), isResult, "ResultJSON");
    } catch (err) {
      // The realm keeps only the latest results (recentKept): an older one is only in its event.
      if (!messageOf(err).includes("results are kept")) throw err;
      return { ranked: false, eloDeltas: Array(seats).fill(0), xp: Array(seats).fill(0), chainPlayerIds: [] };
    }
    return {
      ranked: result.ranked,
      eloDeltas: result.players.map((player) => player.eloDelta),
      xp: result.players.map((player) => player.xp),
      chainPlayerIds: result.players.map((player) => player.playerId),
    };
  }
}

/**
 * The arguments of RecordMatch: id, format, length, winner, surrenderTeam,
 * startAt, endedAt, the seats, then the proof: the sha256 of the match's
 * journal of moves, in hex. The seats follow each other in seat order, each
 * as six fields: the address ("guest" or "bot" for a seat off chain, "#id"
 * for the player noted when the lobby filled, when the key left it), the
 * team, the race, the score and the gems produced, in milli-gems, and the
 * experience the server counted. Each field is its length, as one character
 * ('0' plus the length), then its value: the realm reads it without
 * searching for a separator, which costs gas on chain for every character.
 */
export function recordArgs(
  match: MatchState,
  who: string[] = match.seats.map((seat) => (seat.bot ? "bot" : seat.address)),
): string[] {
  const seats = match.seats
    .map((seat, i) => {
      const off = who[i] === "guest" || who[i] === "bot";
      return [who[i], seat.team, seat.race, seat.stock, seat.produced, off ? 0 : (seat.xp ?? 0)]
        .map((value) => field(String(value)))
        .join("");
    })
    .join("");
  return [
    String(match.id),
    String(match.format),
    String(match.length),
    String(match.winner),
    String(match.surrenderTeam),
    String(match.startAt),
    String(endOf(match)),
    seats,
    match.proof ?? "",
  ];
}

/** A field of the seats of RecordMatch: its length, as '0' plus the length, then its value. */
export function field(value: string): string {
  if (value.length > 74) throw new Error(`a field of a result is too long: ${value}`);
  return String.fromCharCode(48 + value.length) + value;
}

function isUnreachable(err: unknown): boolean {
  return /ECONNREFUSED|fetch failed|ENOTFOUND|socket hang up|node answered 5/.test(messageOf(err));
}

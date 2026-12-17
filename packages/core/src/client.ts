import { TapBatcher } from "./taps.ts";
import { heroActive } from "./heroes.ts";
import { RequestQueue } from "./queue.ts";
import type { GameServer, Move, SendMove } from "./server.ts";
import type { KeyValueStorage } from "./storage.ts";
import {
  AttackKind,
  Boost,
  Building,
  Craft,
  type Fork,
  type Format,
  Hero,
  type Length,
  Race,
  Upgrade,
} from "./types.ts";

/**
 * The game as one player sees it. Moves go to the game server, which
 * referees the match: they cost no GNOT. They go one at a time, through the
 * queue, so that the app can show what is on its way.
 */
export class GameClient {
  readonly queue = new RequestQueue();
  private readonly batchers = new Map<number, TapBatcher>();
  /**
   * The taps on intruders and on the troll that wait for their turn in the
   * queue, by match. Taps sent meanwhile join them, so that on a slow
   * network the queue does not fill with taps sent faster than the server
   * answers, and a move never waits behind them.
   */
  private readonly waitingChases = new Map<number, { hits: ChaseHit[]; sent: Promise<number[]> }>();
  private readonly waitingTrolls = new Map<number, { hits: number; sent: Promise<number[]> }>();

  constructor(
    readonly server: GameServer,
    private readonly storage: KeyValueStorage,
  ) {}

  async createMatch(format: Format, length: Length, race: Race): Promise<number> {
    const id = await this.queue.enqueue("Create match", () => this.server.createMatch(format, length, race));
    this.saveRace(id, race);
    return id;
  }

  async joinMatch(id: number, race: Race, team = -1): Promise<void> {
    await this.queue.enqueue("Join match", () => this.server.joinMatch(id, race, team));
    this.saveRace(id, race);
  }

  /** Changes the race while the lobby is open; races lock when it fills. */
  async changeRace(id: number, race: Race): Promise<void> {
    await this.queue.enqueue("Change race", () => this.server.changeRace(id, race));
    this.saveRace(id, race);
  }

  /** The race chosen for a match on this device, if any: the others see it only once the lobby is full. */
  chosenRace(id: number): Race | null {
    const stored = this.storage.get(`kingofthemine.race.${id}`);
    if (stored === null || stored.trim() === "") return null;
    const race = Number(stored);
    // The storage is the device's: anything else than a race is ignored.
    return isRace(race) ? race : null;
  }

  leaveMatch(id: number) {
    return this.queue.enqueue("Leave", () => this.server.leaveMatch(id));
  }

  /** The tap counter of a match: tap(gain) on each tap; the gems leave with the next move, or flush(). */
  tapBatcher(id: number): TapBatcher {
    let existing = this.batchers.get(id);
    if (!existing) {
      // The tap count survives a reload of the page: it is kept on the device,
      // under its name from before taps were called taps, so a count in progress is kept.
      const key = `kingofthemine.clicks.${id}`;
      const batcher = new TapBatcher(
        (gems) => this.mine(id, gems),
        0, // the match's view sets the limit (TapBatcher.limit)
        () => Date.now(),
        Number(this.storage.get(key) ?? 0),
      );
      let saved = batcher.taps;
      batcher.subscribe(() => {
        if (batcher.taps === saved) return;
        saved = batcher.taps;
        this.storage.set(key, String(saved));
      });
      existing = batcher;
      this.batchers.set(id, existing);
    }
    return existing;
  }

  /** Saves gems mined by hand, in milli-gems, on their own, quietly; returns what the server credited. */
  async mine(id: number, gems: number): Promise<number> {
    const [credited] = await this.queue.enqueue(
      "Save mined gems",
      () => this.server.play(id, [{ kind: "mine", gems: Math.floor(gems) }]),
      true,
    );
    return credited ?? 0;
  }

  // Every move carries the gems mined by hand since the last save, before
  // the move: they are in the stock when it lands.
  private async playWithMinedGems(id: number, label: string, move: Move) {
    const taken = this.batchers.get(id)?.take();
    const moves: Move[] = [move];
    if (taken && taken.gems > 0) moves.unshift({ kind: "mine", gems: Math.floor(taken.gems) });
    try {
      const results = await this.queue.enqueue(label, () => this.server.play(id, moves));
      // The gems went first: the first result is what the server credited for them.
      taken?.done(true, taken.gems > 0 ? (results[0] ?? 0) : 0);
      return results;
    } catch (err) {
      taken?.done(false);
      throw err;
    }
  }

  build(id: number, building: Building) {
    return this.playWithMinedGems(id, `Build ${Building[building]}`, { kind: "build", building });
  }
  upgrade(id: number, upgrade: Upgrade) {
    return this.playWithMinedGems(id, Upgrade[upgrade], { kind: "upgrade", upgrade });
  }
  /** Buys one of the workshop's crafts, once. */
  craft(id: number, craft: Craft) {
    return this.playWithMinedGems(id, Craft[craft], { kind: "craft", craft });
  }
  /** Uses one of the workshop's boosts: Gem Fever, Overdrive or the Crystal Shield. */
  boost(id: number, boost: Boost) {
    return this.playWithMinedGems(id, Boost[boost], { kind: "boost", boost });
  }
  /** Sends an attack, a trap with its setting: everyone sees it on its way. */
  attack(id: number, targetSeat: number, kind: AttackKind, setting?: number) {
    return this.playWithMinedGems(id, AttackKind[kind], {
      kind: "attack",
      target: targetSeat,
      attack: kind,
      ...(setting === undefined ? {} : { setting }),
    });
  }
  /**
   * Taps intruders in the player's mine: taps taken from the same reserve as
   * mining. Several intruders go in one request, at most `maxMoves`; taps
   * sent while a request of taps waits for its turn join it.
   */
  chase(id: number, hits: ChaseHit[], maxMoves: number): Promise<number[]> {
    const waiting = this.waitingChases.get(id);
    if (waiting && joinHits(waiting.hits, hits, maxMoves)) return waiting.sent;
    const entry = { hits: hits.map((hit) => ({ ...hit })), sent: Promise.resolve<number[]>([]) };
    entry.sent = this.queue.enqueue(
      "Chase",
      () => {
        // On its way: the taps sent from now on go in the next request.
        if (this.waitingChases.get(id) === entry) this.waitingChases.delete(id);
        return this.server.play(
          id,
          entry.hits.map((hit) => ({ kind: "chase" as const, ...hit })),
        );
      },
      true,
    );
    this.waitingChases.set(id, entry);
    return entry.sent;
  }
  /** Sends gems, in MG, to a teammate's seat, at once or by convoy: the fee is destroyed, the teammate receives the rest. */
  send(id: number, toSeat: number, gems: number, convoy = false) {
    // convoy is a boolean, but a move is a convoy or not: TypeScript needs each case spelled.
    const move: SendMove = convoy
      ? { kind: "send", to: toSeat, gems, convoy: true }
      : { kind: "send", to: toSeat, gems, convoy: false };
    return this.playWithMinedGems(id, convoy ? "Convoy" : "Send", move);
  }
  /** Sends a fake convoy to a teammate's seat: it shows what a convoy of `gems` MG would carry, and carries nothing. */
  decoy(id: number, toSeat: number, gems: number) {
    return this.playWithMinedGems(id, "Fake convoy", { kind: "send", to: toSeat, gems, decoy: true });
  }
  /** Says one of the fixed emotes to the other players. */
  emote(id: number, emote: number) {
    return this.server.play(id, [{ kind: "emote", emote }]);
  }
  /** Hits the tunnel troll: taps taken from the same reserve as mining. Hits sent while a request of hits waits for its turn join it. */
  hitTroll(id: number, hits: number): Promise<number[]> {
    const waiting = this.waitingTrolls.get(id);
    if (waiting) {
      waiting.hits += hits;
      return waiting.sent;
    }
    const entry = { hits, sent: Promise.resolve<number[]>([]) };
    entry.sent = this.queue.enqueue(
      "Troll",
      () => {
        if (this.waitingTrolls.get(id) === entry) this.waitingTrolls.delete(id);
        return this.server.play(id, [{ kind: "troll", hits: entry.hits }]);
      },
      true,
    );
    this.waitingTrolls.set(id, entry);
    return entry.sent;
  }
  /** Sends an interception at a convoy of the other team. */
  intercept(id: number, convoy: number) {
    return this.playWithMinedGems(id, "Intercept", { kind: "intercept", convoy });
  }
  hireHero(id: number, hero: Hero) {
    return this.playWithMinedGems(id, `Hire ${Hero[hero]}`, { kind: "hire", hero });
  }
  levelUpHero(id: number, hero: Hero) {
    return this.playWithMinedGems(id, `Level up ${Hero[hero]}`, { kind: "levelUp", hero });
  }
  /** Takes a path at a fork reached: free, for the rest of the match. */
  choosePath(id: number, fork: Fork, path: number) {
    return this.playWithMinedGems(id, "Path", { kind: "path", fork, path });
  }
  /** Fires a hero's active; targetSeat is where the Rat Tamer's Pack goes. */
  activateHero(id: number, hero: Hero, targetSeat = -1) {
    return this.playWithMinedGems(id, heroActive[hero], { kind: "useHero", hero, target: targetSeat });
  }
  surrender(id: number) {
    return this.queue.enqueue("Surrender", () => this.server.play(id, [{ kind: "surrender" }]));
  }

  private saveRace(id: number, race: Race) {
    this.storage.set(`kingofthemine.race.${id}`, String(race));
  }
}

/** Taps on one intruder: its attack, its place in the attack, and the taps. */
export interface ChaseHit {
  attack: number;
  intruder: number;
  hits: number;
}

/**
 * Adds `more` to the taps of a request that waits for its turn, one move per
 * intruder; false, and nothing added, when the request would pass `maxMoves`.
 */
function joinHits(waiting: ChaseHit[], more: ChaseHit[], maxMoves: number): boolean {
  const same = (a: ChaseHit, b: ChaseHit) => a.attack === b.attack && a.intruder === b.intruder;
  const added = more.filter((hit) => !waiting.some((w) => same(w, hit)));
  if (waiting.length + added.length > maxMoves) return false;
  for (const hit of more) {
    const existing = waiting.find((w) => same(w, hit));
    if (existing) existing.hits += hit.hits;
    else waiting.push({ ...hit });
  }
  return true;
}

/** Whether a number is one of the races. */
function isRace(value: number): value is Race {
  return Number.isInteger(value) && Race[value] !== undefined;
}

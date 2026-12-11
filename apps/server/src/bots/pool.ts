// The bots: players the server owns, which fill empty seats and play with
// the brain. They play inside the server, as any player does, through the
// moves of the referee (game/games.ts): no transaction, no GNOT. Each has a
// key of its own, kept in the store, so that its address stays the same
// across restarts; the chain sees it only in the results, marked as a bot.

import { randomBytes } from "node:crypto";
import { BotLevel, KeyIdentity, type KeyValueStorage, messageOf, type Move, type Race } from "@kingofthemine/core";
import type { Games } from "../game/games.ts";
import { MaxMoves, NumRaces, seatsOf } from "../game/rules.ts";
import { decide, remember, type BotAction, type BotMemory } from "./brain.ts";
import { DomainError } from "../errors.ts";
import { arrayOf, isString, oneOf, parseJson, recordOf } from "../shape.ts";

/** No bot free, or a match that cannot take bots now. */
export class BotPoolError extends DomainError {}

const names = [
  "Flint",
  "Pebble",
  "Quartz",
  "Cobble",
  "Garnet",
  "Slate",
  "Ember",
  "Basalt",
  "Mica",
  "Jasper",
  "Onyx",
  "Shale",
];

interface Bot {
  address: string;
  name: string;
}

/** Where the bots' keys are kept (in the data folder, never in Postgres), and the level of the bots of each match. */
const keysKey = "bots.keys";
const levelsKey = "bots.levels";
const botLevels = [BotLevel.Easy, BotLevel.Normal, BotLevel.Hard] as const;

export class BotPool {
  private bots: Bot[] = [];
  /** What each bot keeps from one turn to the next in each of its matches, by "match:address". */
  private readonly memories = new Map<string, BotMemory>();

  constructor(
    private readonly games: Games,
    private readonly storage: KeyValueStorage,
    /** How many bots may play at once. */
    private readonly max: number,
  ) {}

  async init(): Promise<void> {
    for (const key of this.keys()) await this.add(key);
  }

  /** The bots' keys, in the order they were made. */
  private keys(): string[] {
    return parseJson(this.storage.get(keysKey) ?? "[]", arrayOf(isString), keysKey);
  }

  /** The level of the bots of each match, by match number. */
  private levels(): Record<string, BotLevel> {
    return parseJson(this.storage.get(levelsKey) ?? "{}", recordOf(oneOf(botLevels)), levelsKey);
  }

  private async add(key: string): Promise<Bot> {
    const address = await (await KeyIdentity.create(key)).address();
    const name = `${names[this.bots.length % names.length]} (bot)`;
    const bot = { address, name };
    this.games.player(address, true, name);
    this.bots.push(bot);
    return bot;
  }

  /** A bot that plays no match, made when all are busy. */
  private async idle(taken: Set<string>): Promise<Bot> {
    const free = this.bots.find(
      (bot) => !taken.has(bot.address) && this.games.activeMatchesOf(bot.address).length === 0,
    );
    if (free) return free;
    if (this.bots.length >= this.max) throw new BotPoolError("all the bots are playing; try again in a few minutes");
    const key = randomBytes(32).toString("hex");
    this.storage.set(keysKey, JSON.stringify([...this.keys(), key]));
    return this.add(key);
  }

  get size(): number {
    return this.bots.length;
  }

  get busy(): number {
    return this.bots.filter((bot) => this.games.activeMatchesOf(bot.address).length > 0).length;
  }

  /** The level of the bots of each match, kept in the store: a restart keeps it. */
  levelOf(matchId: number): BotLevel {
    return this.levels()[matchId] ?? BotLevel.Normal;
  }

  private setLevel(matchId: number, level: BotLevel) {
    const levels = this.levels();
    levels[matchId] = level;
    // Only the matches still going on matter.
    for (const id of Object.keys(levels)) {
      if (Number(id) < matchId - 500) delete levels[id];
    }
    this.storage.set(levelsKey, JSON.stringify(levels));
  }

  /** Seats a bot of `level` in every free seat of an open lobby, of `race` or at random; returns how many. */
  async fill(matchId: number, level: BotLevel = BotLevel.Normal, race?: Race): Promise<number> {
    const view = this.games.view(matchId);
    if (view.status !== "lobby") throw new BotPoolError("this match is not an open lobby");
    this.setLevel(matchId, level);
    const perTeam = seatsOf(view.format) / 2;
    const seats = view.players ?? [];
    const taken = new Set<string>();
    let added = 0;
    for (const team of [0, 1]) {
      for (let i = seats.filter((seat) => seat.team === team).length; i < perTeam; i++) {
        const bot = await this.idle(taken);
        taken.add(bot.address);
        this.games.join(matchId, bot.address, race ?? (Math.floor(Math.random() * NumRaces) as Race), team);
        added++;
      }
    }
    return added;
  }

  /** Plays one action for every bot in a match. */
  tick(): void {
    const playing = new Set<string>();
    for (const bot of this.bots) {
      for (const id of this.games.activeMatchesOf(bot.address)) playing.add(`${id}:${bot.address}`);
    }
    for (const key of this.memories.keys()) if (!playing.has(key)) this.memories.delete(key);
    for (const bot of this.bots) {
      for (const id of this.games.activeMatchesOf(bot.address)) {
        try {
          const view = this.games.view(id);
          const me = view.players?.find((player) => player.playerId === this.games.playerOf(bot.address)?.id);
          if (!me) continue;
          const key = `${id}:${bot.address}`;
          const memory = this.memories.get(key) ?? {};
          this.memories.set(key, memory);
          const action = decide(view, me, this.levelOf(id), undefined, memory);
          const moves = toMoves(action);
          if (moves.length > 0) {
            this.games.play(id, bot.address, moves.slice(0, MaxMoves));
            remember(memory, action, view.now);
          }
        } catch (err) {
          // A move the rules refuse: the bot tries something else next turn.
          console.warn(`bot ${bot.name} in match ${id}: ${messageOf(err)}`);
        }
      }
    }
  }
}

/** The moves of a bot's action: one "chase" per intruder of its batched taps, none for "wait", the move itself otherwise. */
export function toMoves(action: BotAction): Move[] {
  switch (action.kind) {
    case "chase":
      return action.hits.map((hit) => ({ kind: "chase", ...hit }));
    case "wait":
      return [];
    default:
      return [action];
  }
}

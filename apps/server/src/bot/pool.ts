// The bots: players the server owns, which fill empty seats and play with
// the brain. They play inside the server, as any player does, through the
// moves of the referee (game/games.ts): no transaction, no GNOT. Each has a
// key of its own, kept in the store, so that its address stays the same
// across restarts; the chain sees it only in the results, marked as a bot.

import { randomBytes } from "node:crypto";
import { BotLevel, KeyIdentity, Race, type KeyValueStorage } from "@clickerwars/core";
import type { Games, Move } from "../game/games.ts";
import { decide, type BotAction } from "./brain.ts";
import { messageOf } from "../errors.ts";

const names = ["Flint", "Pebble", "Quartz", "Cobble", "Garnet", "Slate", "Ember", "Basalt", "Mica", "Jasper", "Onyx", "Shale"];

interface Bot {
  address: string;
  name: string;
}

export class BotPool {
  private bots: Bot[] = [];

  constructor(
    private readonly games: Games,
    private readonly storage: KeyValueStorage,
    /** How many bots may play at once. */
    private readonly max: number,
  ) {}

  async init(): Promise<void> {
    const keys = JSON.parse(this.storage.get("bots.keys") ?? "[]") as string[];
    for (const key of keys) await this.add(key);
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
    const free = this.bots.find((b) => !taken.has(b.address) && this.games.activeMatchesOf(b.address).length === 0);
    if (free) return free;
    if (this.bots.length >= this.max) throw new Error("all the bots are playing; try again in a few minutes");
    const key = randomBytes(32).toString("hex");
    const keys = JSON.parse(this.storage.get("bots.keys") ?? "[]") as string[];
    this.storage.set("bots.keys", JSON.stringify([...keys, key]));
    return this.add(key);
  }

  get size(): number {
    return this.bots.length;
  }

  get busy(): number {
    return this.bots.filter((b) => this.games.activeMatchesOf(b.address).length > 0).length;
  }

  /** The level of the bots of each match, kept in the store: a restart keeps it. */
  levelOf(matchId: number): BotLevel {
    const levels = JSON.parse(this.storage.get("bots.levels") ?? "{}") as Record<string, BotLevel>;
    return levels[matchId] ?? BotLevel.Normal;
  }

  private setLevel(matchId: number, level: BotLevel) {
    const levels = JSON.parse(this.storage.get("bots.levels") ?? "{}") as Record<string, BotLevel>;
    levels[matchId] = level;
    // Only the matches still going on matter.
    for (const id of Object.keys(levels)) if (Number(id) < matchId - 500) delete levels[id];
    this.storage.set("bots.levels", JSON.stringify(levels));
  }

  /** Seats a bot of `level` in every free seat of an open lobby, of `race` or at random; returns how many. */
  async fill(matchId: number, level: BotLevel = BotLevel.Normal, race?: Race): Promise<number> {
    const view = this.games.view(matchId);
    if (view.status !== "lobby") throw new Error("this match is not an open lobby");
    this.setLevel(matchId, level);
    const perTeam = view.format === 1 ? 2 : 1;
    const seats = view.players ?? [];
    const taken = new Set<string>();
    let added = 0;
    for (const team of [0, 1]) {
      for (let i = seats.filter((s) => s.team === team).length; i < perTeam; i++) {
        const bot = await this.idle(taken);
        taken.add(bot.address);
        this.games.join(matchId, bot.address, race ?? (Math.floor(Math.random() * 4) as Race), team);
        added++;
      }
    }
    return added;
  }

  /** Plays one action for every bot in a match. */
  tick(): void {
    for (const bot of this.bots) {
      for (const id of this.games.activeMatchesOf(bot.address)) {
        try {
          const view = this.games.view(id);
          const me = view.players?.find((p) => p.playerId === this.games.playerOf(bot.address)?.id);
          if (!me) continue;
          const moves = toMoves(decide(view, me, this.levelOf(id)));
          if (moves.length > 0) this.games.play(id, bot.address, moves.slice(0, 16));
        } catch (err) {
          // A move the rules refuse: the bot tries something else next turn.
          console.warn(`bot ${bot.name} in match ${id}: ${messageOf(err)}`);
        }
      }
    }
  }
}

export function toMoves(a: BotAction): Move[] {
  switch (a.kind) {
    case "mine":
      return [{ kind: "mine", gems: a.gems }];
    case "build":
      return [{ kind: "build", building: a.building }];
    case "upgrade":
      return [{ kind: "upgrade", upgrade: a.upgrade }];
    case "craft":
      return [{ kind: "craft", craft: a.craft }];
    case "boost":
      return [{ kind: "boost", boost: a.boost }];
    case "attack":
      return [{ kind: "attack", target: a.target, attack: a.attack, ...(a.setting !== undefined ? { setting: a.setting } : {}) }];
    case "chase":
      return a.hits.map((h) => ({ kind: "chase" as const, attack: h.attack, intruder: h.intruder, hits: h.hits }));
    case "send":
      return [{ kind: "send", to: a.to, gems: a.gems, ...(a.decoy ? { decoy: true } : {}) }];
    case "intercept":
      return [{ kind: "intercept", convoy: a.convoy }];
    case "troll":
      return [{ kind: "troll", hits: a.hits }];
    case "emote":
      return [{ kind: "emote", emote: a.emote }];
    case "hire":
      return [{ kind: "hire", hero: a.hero }];
    case "levelUp":
      return [{ kind: "levelUp", hero: a.hero }];
    case "useHero":
      return [{ kind: "useHero", hero: a.hero, target: a.target }];
    case "path":
      return [{ kind: "path", fork: a.fork, path: a.path }];
    case "wait":
      return [];
  }
}

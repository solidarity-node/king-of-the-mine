// The bots: a pool of keys the server owns, marked as bots on chain, funded
// by the server, that fill empty seats and play with the brain.

import { randomBytes } from "node:crypto";
import { ChainReader, GameClient, KeySigner, Race, qevalValues, type MatchView } from "@clickerwars/core";
import { decide, type BotAction } from "./brain.ts";
import { PrefixedStorage, type FileStorage } from "../storage.ts";

export interface PoolDeps {
  reader: ChainReader;
  rpcUrl: string;
  feePerGas: number;
  storage: FileStorage;
  size: number;
  /** Calls a players-realm function with the server key. */
  markBot: (address: string) => Promise<unknown>;
  /** Sends ugnot from the server key. */
  fund: (address: string, ugnot: number) => Promise<unknown>;
}

interface Bot {
  address: string;
  signer: KeySigner;
  client: GameClient;
  playerId: number | null;
  matchId: number | null;
  acting: boolean;
}

const fundBelow = 2_000_000; // 2 GNOT
const fundAmount = 5_000_000; // 5 GNOT

export class BotPool {
  private bots: Bot[] = [];

  constructor(private readonly deps: PoolDeps) {}

  async init(): Promise<void> {
    const { storage } = this.deps;
    const keys: string[] = JSON.parse(storage.get("bots.keys") ?? "[]") as string[];
    while (keys.length < this.deps.size) keys.push(randomBytes(32).toString("hex"));
    storage.set("bots.keys", JSON.stringify(keys));
    for (const key of keys) {
      const signer = await KeySigner.create(key, this.deps.rpcUrl, { defaultGasWanted: 30_000_000, feePerGas: this.deps.feePerGas });
      const address = await signer.address();
      const client = new GameClient(this.deps.reader, signer, new PrefixedStorage(storage, `bot.${address}.`));
      const matchId = Number(storage.get(`bot.${address}.match`)) || null;
      this.bots.push({ address, signer, client, playerId: null, matchId, acting: false });
    }
  }

  get busy(): number {
    return this.bots.filter((b) => b.matchId !== null).length;
  }

  get size(): number {
    return this.bots.length;
  }

  /** Seats bots in every free seat of an open lobby; returns how many. */
  async fill(matchId: number): Promise<number> {
    const view = await this.deps.reader.match(matchId);
    if (view.status !== "lobby") throw new Error("this match is not an open lobby");
    const perTeam = view.format === 1 ? 2 : 1;
    const seats = view.players ?? [];
    const free: number[] = [];
    for (const team of [0, 1]) {
      const taken = seats.filter((s) => s.team === team).length;
      for (let i = taken; i < perTeam; i++) free.push(team);
    }
    const idle = this.bots.filter((b) => b.matchId === null);
    if (idle.length < free.length) throw new Error("not enough idle bots, try again later");
    let added = 0;
    for (const team of free) {
      const bot = idle[added]!;
      await this.prepare(bot);
      const race = Math.floor(Math.random() * 4) as Race;
      await bot.client.joinMatch(matchId, race, team);
      this.assign(bot, matchId);
      bot.playerId = await this.deps.reader.playerIdOf(bot.address);
      added++;
    }
    return added;
  }

  /** Marks a bot key on chain before its first action, and keeps it funded. */
  private async prepare(bot: Bot) {
    // Read the mark on chain every time: a local flag would go stale when a
    // development chain restarts from scratch.
    const { reader } = this.deps;
    const mark = qevalValues(await reader.qeval(reader.config.playersPath, `MarkOf("${bot.address}")`))[0]?.[0];
    if (mark !== "2") await this.deps.markBot(bot.address);
    if ((await bot.signer.balanceUgnot()) < fundBelow) await this.deps.fund(bot.address, fundAmount);
  }

  private assign(bot: Bot, matchId: number | null) {
    bot.matchId = matchId;
    if (matchId === null) this.deps.storage.remove(`bot.${bot.address}.match`);
    else this.deps.storage.set(`bot.${bot.address}.match`, String(matchId));
  }

  /** Plays one turn for every bot in a match. */
  async tick(): Promise<void> {
    await Promise.all(this.bots.filter((b) => b.matchId !== null && !b.acting).map((b) => this.turn(b)));
  }

  private async turn(bot: Bot) {
    bot.acting = true;
    try {
      const view = await this.deps.reader.match(bot.matchId!);
      if (view.status === "settled" || view.status === "cancelled") {
        this.assign(bot, null);
        return;
      }
      bot.playerId ??= await this.deps.reader.playerIdOf(bot.address);
      const me = view.players?.find((p) => p.playerId === bot.playerId);
      if (!me) {
        this.assign(bot, null); // left or never seated
        return;
      }
      await this.play(bot, view, decide(view, me));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.includes("unknown match")) this.assign(bot, null); // e.g. a chain restarted from scratch
      else console.warn(`bot ${bot.address.slice(0, 10)}: ${message}`);
    } finally {
      bot.acting = false;
    }
  }

  private async play(bot: Bot, view: MatchView, action: BotAction) {
    const c = bot.client;
    switch (action.kind) {
      case "reveal":
        return c.revealRace(view.id);
      case "settle":
        return c.settle(view.id);
      case "click":
        return c.sendClicks(view.id, action.count);
      case "build":
        return c.build(view.id, action.building);
      case "upgrade":
        return c.upgrade(view.id, action.upgrade);
      case "attack":
        return c.attack(view.id, action.target, action.attack);
      case "ferret":
        return c.buyFerret(view.id);
      case "hide":
        return c.hide(view.id);
      case "hire":
        return c.hireHero(view.id, action.hero);
      case "levelUp":
        return c.levelUpHero(view.id, action.hero);
      case "useHero":
        return c.useHero(view.id, action.hero, action.target);
      case "wait":
        return;
    }
  }
}

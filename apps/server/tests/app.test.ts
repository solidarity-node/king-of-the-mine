// The whole server, booted as main.ts boots it (AppModule), on stores in
// memory and a chain that does not answer: the routes, their pipes, the
// session guard, the error filter and the wiring of the modules, through
// HTTP. The game goes on without the chain; what needs it answers 503.

import "reflect-metadata";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GnoWallet } from "@gnolang/gno-js-client";
import {
  Building,
  ChainReader,
  Format,
  Length,
  MemoryStorage,
  Race,
  bytesToBase64,
  sessionMessage,
  utf8,
} from "@kingofthemine/core";
import { Global, Module } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import type { NestExpressApplication } from "@nestjs/platform-express";
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { AppModule } from "../src/app.module.ts";
import { type ChainReads, ServerKey } from "../src/chain/serverKey.ts";
import { Config } from "../src/config/config.ts";
import { GAME_STORE, STORE } from "../src/db/db.module.ts";
import { MemoryGameStore } from "../src/db/games.ts";
import { Unavailable } from "../src/errors.ts";
import { setUpHttp } from "../src/http/app.ts";

const dataDir = mkdtempSync(join(tmpdir(), "kingofthemine-"));
const config: Config = { ...new Config(), dev: false, brevoKey: undefined, dataDir, bots: 4 };

const chainDown = () => new Unavailable("the chain cannot be reached; try again in a minute");
/** A chain that does not answer: no player is known there yet. */
const reader = {
  config: { gamePath: config.gamePath, playersPath: config.playersPath },
  playerIdOf: async () => null,
  qeval: async () => {
    throw new Error("fetch failed");
  },
} satisfies ChainReads;
/** The server key of a chain that does not answer: never connected. */
const serverKey = {
  address: "g1server",
  connected: false,
  whenConnected: () => undefined,
  mustBeConnected: () => {
    throw chainDown();
  },
  send: async () => {
    throw chainDown();
  },
  call: async () => {
    throw chainDown();
  },
  balance: async () => 0,
  transfer: async () => {
    throw chainDown();
  },
} satisfies Pick<
  ServerKey,
  "address" | "connected" | "whenConnected" | "mustBeConnected" | "send" | "call" | "balance" | "transfer"
>;

/** What the server runs on, in memory: what ConfigModule, DbModule and ChainModule give. */
@Global()
@Module({
  providers: [
    { provide: Config, useValue: config },
    { provide: STORE, useValue: new MemoryStorage() },
    { provide: GAME_STORE, useValue: new MemoryGameStore() },
    { provide: ChainReader, useValue: reader },
    { provide: ServerKey, useValue: serverKey },
  ],
  exports: [Config, STORE, GAME_STORE, ChainReader, ServerKey],
})
class InMemory {}

let app: NestExpressApplication;
let url = "";

beforeAll(async () => {
  app = await NestFactory.create<NestExpressApplication>(AppModule.on([InMemory]), { logger: false });
  setUpHttp(app);
  await app.listen(0, "127.0.0.1");
  url = await app.getUrl();
});

afterAll(async () => {
  await app.close();
  rmSync(dataDir, { recursive: true, force: true });
});

/** A request to the server; the answer's status and JSON body. */
async function call(method: "GET" | "POST", path: string, options: { token?: string; body?: unknown } = {}) {
  const res = await fetch(`${url}${path}`, {
    method,
    headers: {
      "content-type": "application/json",
      ...(options.token ? { authorization: `Bearer ${options.token}` } : {}),
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

/** Opens a session for the key made of `fill`, as the app does; returns its token. */
async function signIn(fill: number): Promise<{ token: string; address: string }> {
  const wallet = await GnoWallet.fromPrivateKey(new Uint8Array(32).fill(fill));
  const signer = wallet.getSigner();
  const address = await wallet.getAddress();
  const at = Math.floor(Date.now() / 1000);
  const signature = bytesToBase64(await signer.signData(utf8.encode(sessionMessage(address, at))));
  const pubKey = bytesToBase64(await signer.getPublicKey());
  const { status, body } = await call("POST", "/session", { body: { address, at, pubKey, signature } });
  expect(status).toBe(200);
  return { token: body.token as string, address };
}

describe("the server, through HTTP", () => {
  test("open routes answer anyone; the others need a session", async () => {
    expect(await call("GET", "/health")).toMatchObject({ status: 200, body: { ok: true, chain: false } });
    // How to play: the rules' numbers, and those of the accounts.
    expect(await call("GET", "/help")).toMatchObject({
      status: 200,
      body: {
        seconds: [180, 300, 900],
        workshopLengths: [Length.Medium, Length.Long],
        rankedLevel: 5,
        titles: [
          { level: 10, title: "Tunneler", frame: "bronze" },
          { level: 25, title: "Gem Hunter", frame: "silver" },
          { level: 50, title: "Gem Baron", frame: "gold" },
          { level: 100, title: "Mountain King", frame: "crystal" },
        ],
        startingRating: 1000,
        names: { min: 3, max: 16, allowed: "abcdefghijklmnopqrstuvwxyz0123456789_" },
      },
    });
    expect(await call("GET", "/nowhere")).toEqual({ status: 404, body: { error: "not found" } });
    expect(await call("GET", "/me")).toEqual({ status: 401, body: { error: "open a session first" } });
    expect(await call("GET", "/me", { token: "not-a-session-token" })).toMatchObject({ status: 401 });
    expect(await call("POST", "/session", { body: { address: "g1nope", at: 0 } })).toEqual({
      status: 401,
      body: { error: "invalid address" },
    });
  });

  test("a player opens a session, makes a match and plays it", async () => {
    const ana = await signIn(7);
    expect(await call("GET", "/me", { token: ana.token })).toMatchObject({
      status: 200,
      body: { address: ana.address, level: 1 },
    });
    // The ad break comes every second match, as the server says.
    expect(await call("GET", "/ads", { token: ana.token })).toEqual({
      status: 200,
      body: { mode: config.ads, noAds: false, every: 2 },
    });

    // The pipes refuse what the server cannot use, before the route runs.
    const bad = await call("POST", "/matches", { token: ana.token, body: { format: 9, length: 1, race: 0 } });
    expect(bad).toEqual({ status: 400, body: { error: "unknown format, length or race" } });
    expect((await call("GET", "/matches/abc")).status).toBe(404);
    // A length the rules do not offer: 409 from the referee.
    const long = { format: Format.Duel, length: Length.Long, race: Race.Gnome };
    expect(await call("POST", "/matches", { token: ana.token, body: long })).toMatchObject({ status: 409 });

    const duel = { format: Format.Duel, length: Length.Short, race: Race.Gnome };
    const made = await call("POST", "/matches", { token: ana.token, body: duel });
    expect(made.status).toBe(200);
    const id = made.body.id as number;
    expect(await call("GET", `/matches/${id}`)).toMatchObject({ status: 200, body: { id, status: "lobby" } });
    expect(await call("GET", "/matches/999")).toEqual({ status: 404, body: { error: "unknown match" } });
    expect(await call("GET", "/matches/open")).toMatchObject({ status: 200, body: [{ id }] });

    // The bots fill the other seat; the countdown keeps the moves for later.
    expect(await call("POST", "/bots/fill", { token: ana.token, body: { matchId: id } })).toEqual({
      status: 200,
      body: { added: 1 },
    });
    const early = await call("POST", `/matches/${id}/moves`, {
      token: ana.token,
      body: { moves: [{ kind: "build", building: Building.Prospector }] },
    });
    expect(early.status).toBe(409);
    // The moves are checked by their kind before the referee sees them (400); the referee checks their values (409).
    const play = (moves: unknown) => call("POST", `/matches/${id}/moves`, { token: ana.token, body: { moves } });
    expect(await play([])).toEqual({ status: 400, body: { error: "send 1 to 16 moves" } });
    expect(await play("build")).toEqual({ status: 400, body: { error: "send 1 to 16 moves" } });
    expect(await play([{ kind: "build", building: "1" }])).toEqual({
      status: 400,
      body: { error: "move 1: building must be a whole number" },
    });
    expect(await play([{ kind: "build", building: 1 }, { kind: "dance" }])).toEqual({
      status: 400,
      body: { error: "move 2: unknown kind of move" },
    });
    expect(await play([{ kind: "send", to: 1, gems: 5_000, convoy: true, decoy: true }])).toEqual({
      status: 400,
      body: { error: "move 1: a send is a convoy or a fake convoy, not both" },
    });
    expect(await play([{ kind: "chase", attack: 1, intruder: 0, hits: Number.NaN }])).toMatchObject({ status: 400 });
    expect(await play([{ kind: "build", building: 99 }])).toMatchObject({ status: 409 });
    expect(await call("GET", `/matches/${id}/journal`)).toMatchObject({ status: 409 });

    // Click statistics: only for a player of the match, and a count that can be.
    const clicks = (body: unknown, token = ana.token) => call("POST", "/stats/clicks", { token, body });
    expect(await clicks({ matchId: id, clicks: 12 })).toEqual({ status: 200, body: { clicks: 12 } });
    expect(await clicks({ matchId: id, clicks: -1 })).toEqual({ status: 400, body: { error: "invalid click count" } });
    const ben = await signIn(8);
    expect(await clicks({ matchId: id, clicks: 3 }, ben.token)).toEqual({
      status: 403,
      body: { error: "you do not play in this match" },
    });
    expect(await call("GET", `/stats/clicks?match=${id}`)).toEqual({
      status: 200,
      body: { matchId: id, clicks: { [ana.address]: 12 } },
    });

    // One match at a time: Find a player refuses a player whose match is under way.
    expect(await call("POST", "/queue", { token: ana.token, body: duel })).toEqual({
      status: 409,
      body: { error: "you are playing a match already: finish it first" },
    });
  });

  test("Find a player checks the choice, then queues", async () => {
    const cyd = await signIn(9);
    const long = { format: Format.Duel, length: Length.Long, race: Race.Gnome };
    expect(await call("POST", "/queue", { token: cyd.token, body: long })).toEqual({
      status: 400,
      body: { error: "matches last 3 or 5 minutes for now" },
    });
    const locked = { format: Format.Duel, length: Length.Short, race: Race.Sprite };
    expect(await call("POST", "/queue", { token: cyd.token, body: locked })).toMatchObject({ status: 409 });
    const duel = { format: Format.Duel, length: Length.Short, race: Race.Gnome };
    expect(await call("POST", "/queue", { token: cyd.token, body: duel })).toMatchObject({
      status: 200,
      body: { status: "waiting" },
    });
    expect(await call("POST", "/queue/leave", { token: cyd.token })).toEqual({
      status: 200,
      body: { status: "none" },
    });
  });

  test("without the chain, a guest's card is empty and what needs the chain answers 503", async () => {
    const dan = await signIn(10);
    expect(await call("GET", "/card", { token: dan.token })).toMatchObject({ status: 200, body: { card: null } });
    expect(await call("POST", "/card/gas", { token: dan.token })).toEqual({
      status: 503,
      body: { error: "the chain cannot be reached right now" },
    });
    expect(await call("GET", "/friends", { token: dan.token })).toMatchObject({
      status: 200,
      body: { need: "signin" },
    });
    expect(await call("POST", "/friends/add", { token: dan.token, body: { name: "flint" } })).toEqual({
      status: 403,
      body: { error: "sign in to have friends" },
    });
    expect(await call("POST", "/auth/email/start", { token: dan.token, body: { email: "dan@example.com" } })).toEqual({
      status: 503,
      body: { error: "sign-in by email is not set up on this server yet" },
    });
    // Support: a guest's ticket is kept, numbered, even without the chain or an email service.
    expect(await call("GET", "/support", { token: dan.token })).toEqual({
      status: 200,
      body: { replyTo: null, purchases: [], matches: [], tickets: [] },
    });
    expect(await call("POST", "/support", { token: dan.token, body: { topic: "bug", message: "short" } })).toEqual({
      status: 400,
      body: { error: "write at least 10 characters" },
    });
    const ticket = await call("POST", "/support", {
      token: dan.token,
      body: { topic: "bug", message: "The crystal stopped mining.", email: "dan@example.com" },
    });
    expect(ticket).toMatchObject({ status: 200, body: { n: 1, view: { tickets: [{ n: 1, topic: "bug" }] } } });
    expect(await call("GET", "/players/of/g1nope")).toEqual({ status: 404, body: { error: "not found" } });
    expect(await call("GET", `/players/of/${dan.address}`)).toMatchObject({ status: 200 });
  });
});

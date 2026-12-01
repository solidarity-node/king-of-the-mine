// The Clicker Wars server. It referees the matches (game/), which cost the
// players nothing, and plays the bots that fill empty seats (bot/). Only the
// result of each match goes to the chain, paid by the server key
// (results.ts); the chain also keeps the ratings and the pseudonyms.
// It also keeps the click statistics, and
// a faucet for guests who will need GNOT later, for skins.
//
// Configuration, from the environment:
//   RPC_URL          JSON-RPC of the node             (default http://127.0.0.1:26657)
//   SERVER_MNEMONIC  seed of the server key           (required unless DEV=1)
//   DEV=1            use the public gnodev test key, for a local chain only
//   GAME_PATH, PLAYERS_PATH                           (defaults: the v1 realms)
//   PORT             HTTP port                        (default 8787)
//   GRANT_UGNOT      amount per grant                 (default 2000000, 2 GNOT)
//   FEE_PER_GAS      ugnot per gas                    (default 0.001)
//   RECORD_GAS       gas asked to record a 1v1        (default 30000000; measured 19.0 M with a new bot)
//   RECORD_GAS_2V2   gas asked to record a 2v2        (default 50000000; measured 30.6 M with two new bots)
//   BOTS             how many bots may play at once   (default 24)
//   DATA_DIR         where matches, sessions and bot keys live (default .data)
//   APP_URL          the app, where sign-in links lead  (default http://localhost:5173)
//   BREVO_API_KEY    sends sign-in emails; without it, links only go to the log (DEV=1 only)
//   MAIL_FROM        the sender of sign-in emails

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { BotLevel, ChainReader, Format, KeySigner, TxQueue, qevalString, qevalValues, type AdsView, type Length, type LevelDef, type Profile, type Race, type RankingBoard } from "@clickerwars/core";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { EmailAccounts, mailer } from "./accounts.ts";
import { Sessions, addressPattern } from "./auth.ts";
import { BotPool } from "./bot/pool.ts";
import { Homes } from "./homes.ts";
import { Campaign, CampaignError, campaignCalls } from "./campaign.ts";
import { ChallengeError, Challenges } from "./challenges.ts";
import { Games, NotFound, isGameError, type Move } from "./game/games.ts";
import { offeredLengths } from "./game/rules.ts";
import { Profiles, avatarLevels, heroLevels, raceLevels, raceLocked } from "./progression.ts";
import { TopUpRefused, TopUps, checkName, saveNeeds } from "./cards.ts";
import { Rankings, rankingBoards } from "./ranking.ts";
import { Queue } from "./matchmaking.ts";
import { ResultRecorder } from "./results.ts";
import { Shop, ShopError, catalogueCalls, type ChainCatalog } from "./shop.ts";
import { ClickStats } from "./stats.ts";
import { FileStorage, JsonFile } from "./storage.ts";

// The well-known gnodev test1 seed (gno.land/pkg/integration DefaultAccount_Seed).
const devSeed =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

// Gas asked for the server's other transactions, about twice what they used
// on gnodev: fees are paid on the gas asked, not on the gas used.
/** The first bind of an email account's key: MarkGuest and BindAddress, 6.3 to 8.5 M used. */
const BIND_GAS = 15_000_000;
/** A grant of the shop after a demo payment: 5.8 to 7.6 M used. */
const GRANT_GAS = 15_000_000;
/** Ten items of the shop's catalogue: 7.7 to 11.8 M used. */
const CATALOGUE_GAS = 25_000_000;
/** Gas for a batch of campaign chapters and levels, added by the server on gnodev. */
const CAMPAIGN_GAS = 30_000_000;

const env = process.env;
const config = {
  rpcUrl: env.RPC_URL ?? "http://127.0.0.1:26657",
  gamePath: env.GAME_PATH ?? "gno.land/r/nym-clickerwars042/clickerwars/v1",
  playersPath: env.PLAYERS_PATH ?? "gno.land/r/nym-clickerwars042/players",
  shopPath: env.SHOP_PATH ?? "gno.land/r/nym-clickerwars042/shop/v1",
  campaignPath: env.CAMPAIGN_PATH ?? "gno.land/r/nym-clickerwars042/campaign/v1",
  // Test mode: the demo payment page gives premium items for free. Off with SHOP_DEMO=0.
  shopDemo: env.SHOP_DEMO !== "0",
  // The ad break after every second match: "demo" plays a 5-second placeholder in place of the ad network's video; "off" plays none.
  ads: (env.ADS === "off" ? "off" : "demo") as AdsView["mode"],
  demoBuysPerIpPerHour: env.DEV === "1" ? 1000 : 20,
  port: Number(env.PORT ?? 8787),
  grant: Number(env.GRANT_UGNOT ?? 2_000_000),
  topUpBelow: 500_000,
  // Every local player shares 127.0.0.1: on a dev chain, the limit would stop a test.
  grantsPerIpPerDay: env.DEV === "1" ? 1000 : 3,
  feePerGas: Number(env.FEE_PER_GAS ?? 0.001),
  recordGas: Number(env.RECORD_GAS ?? 30_000_000),
  recordGas2v2: Number(env.RECORD_GAS_2V2 ?? 50_000_000),
  bots: Number(env.BOTS ?? 24),
  dataDir: env.DATA_DIR ?? ".data",
  fillsPerIpPerHour: env.DEV === "1" ? 1000 : 20,
  dev: env.DEV === "1",
  appUrl: (env.APP_URL ?? "http://localhost:5173").replace(/\/$/, ""),
  brevoKey: env.BREVO_API_KEY,
  mailFrom: env.MAIL_FROM,
  signinsPerIpPerHour: env.DEV === "1" ? 1000 : 5,
};

const mnemonic = env.SERVER_MNEMONIC ?? (env.DEV === "1" ? devSeed : undefined);
if (!mnemonic) {
  console.error("SERVER_MNEMONIC is required (or DEV=1 on a local chain)");
  process.exit(1);
}

// ── The matches ──

const store = new FileStorage(`${config.dataDir}/state.json`);
const reader = new ChainReader({ rpcUrl: config.rpcUrl, gamePath: config.gamePath, playersPath: config.playersPath });

/**
 * The player on chain of a session's key: the one the chain knows for it, or
 * for the key of an email account that has not acted on chain yet, its
 * account's player. null when there is none yet.
 */
async function chainIdOf(address: string): Promise<number | null> {
  const id = await reader.playerIdOf(address);
  if (id !== null) return id;
  return accounts.pendingOf(address)?.playerId || null;
}

// Levels live on chain; the server keeps the last one it read.
const profiles = new Profiles(store, async (address): Promise<Profile | null> => {
  const id = await chainIdOf(address);
  if (id === null) return null;
  return JSON.parse(qevalString(await reader.qeval(config.gamePath, `ProfileJSON(${id})`))) as Profile;
});
// A signed-in player saves their name and avatar themselves: the server sends their key the GNOT it costs.
const topUps = new TopUps({
  balance: (address) => (provider ? provider.getBalance(address, "ugnot") : Promise.resolve(0)),
  send: async (address, ugnot) => void (await transfer(address, ugnot)),
});

// "Find a player": players who want the same match meet; bots fill the seats after a while.
const matchQueue = new Queue(
  {
    create: (address, format, length, race) => games.create(address, format, length, race),
    join: (id, address, race, team) => games.join(id, address, race, team),
    fillWithBots: (id) => pool.fill(id),
  },
  () => games.clock(),
);

// The rankings live on chain too; the server keeps each answer a few seconds.
const rankings = new Rankings(async (expr) => qevalString(await reader.qeval(config.gamePath, expr)));
const games = new Games(new JsonFile(`${config.dataDir}/games.json`), undefined, (address) => profiles.get(address).level);
const sessions = new Sessions(store);
// Every key of a player keeps its progress here under one home: another device or a sign-in by email finds it.
const homes = new Homes({
  store: new FileStorage(`${config.dataDir}/homes.json`),
  chainIdOf,
  accountHome: (address) => accounts.pendingOf(address)?.home ?? "",
});
const home = (address: string) => homes.of(address);
const pool = new BotPool(games, store, config.bots);
// Challenges, badges and nuggets: kept by the server, counted when a match is settled.
const challenges = new Challenges({
  store: new FileStorage(`${config.dataDir}/challenges.json`),
  clock: () => games.clock(),
  levelOf: (address) => profiles.get(address).level,
  botLevelOf: (id) => pool.levelOf(id),
  home,
});
// The story mode: the levels on chain, the stars here.
const campaign = new Campaign({
  store: new FileStorage(`${config.dataDir}/campaign.json`),
  challenges,
  readChain: async () => qevalString(await reader.qeval(config.campaignPath, "LevelsJSON()")),
  realm: config.campaignPath,
  clock: () => games.clock(),
  home,
});
// A story level counts for the story only: no daily challenge, no result on chain.
games.onSettle = (m) => (m.level ? campaign.settle(m) : challenges.settle(m));
// The shop: premium items on chain, the rest and what each player wears here.
const shop = new Shop({
  store: new FileStorage(`${config.dataDir}/shop.json`),
  challenges,
  chain: () => {
    const signer = chainSigner;
    if (!signer) return null;
    return {
      // The key of an email account not bound yet reads what its account's player owns.
      catalog: async (address) => {
        const at = accounts.pendingOf(address)?.chainAddress || address;
        return JSON.parse(qevalString(await reader.qeval(config.shopPath, `CatalogJSON("${at}")`))) as ChainCatalog;
      },
      grant: async (address, item, payment) =>
        void (await queue.enqueue("Grant a shop item", () =>
          signer.callMany(config.shopPath, [{ func: "Grant", args: [address, item, String(payment)] }], { gasWanted: GRANT_GAS }),
        )),
    };
  },
  shopPath: config.shopPath,
  demo: config.shopDemo,
  clock: () => games.clock(),
  home,
});
games.seatExtras = (address) => shop.seatExtras(address);
const clickStats = new ClickStats(new FileStorage(`${config.dataDir}/stats.json`), (id, address) => {
  try {
    return games.match(id).seats.some((s) => s.address === address);
  } catch {
    return false;
  }
});

// ── The chain: results, marks, faucet ──

const queue = new TxQueue(); // the server key sends one transaction at a time
const wallet = await GnoWallet.fromMnemonic(mnemonic);
const serverAddress = await wallet.getAddress();
let provider: GnoJSONRPCProvider | null = null;
let chainSigner: KeySigner | null = null;
/** Sends the results not on chain yet; null until the chain answers. Shares the server key's queue with the faucet. */
let recordResults: (() => Promise<void>) | null = null;

function fee(gasWanted: number) {
  return { gas_wanted: BigInt(gasWanted), gas_fee: `${Math.ceil(gasWanted * config.feePerGas)}ugnot` };
}

const callPlayers = (func: string, args: string[]) =>
  queue.enqueue(func, () =>
    wallet.callMethod(config.playersPath, func, args, TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee(30_000_000)),
  );

function transfer(address: string, ugnot: number) {
  return queue.enqueue("transfer", () =>
    wallet.transferFunds(address, new Map([["ugnot", ugnot]]), TransactionEndpoint.BROADCAST_TX_COMMIT, fee(2_000_000)),
  );
}

async function readAddress(expr: string): Promise<string> {
  const raw = await reader.qeval(config.playersPath, expr);
  return raw.match(/"(g1[0-9a-z]+)"/)?.[1] ?? "";
}

// On a chain where the server key is also the admin (gnodev), it designates
// itself as the server key. Elsewhere the admin does it once, by hand.
async function ensureServerRole() {
  const [admin, server] = [await readAddress("Admin()"), await readAddress("Server()")];
  if (server === serverAddress) return;
  if (admin === serverAddress) {
    await callPlayers("SetServer", [serverAddress]);
    console.log("designated itself as the server key");
    return;
  }
  console.warn(`warning: the players realm has server ${server || "(none)"}; ask the admin to call SetServer(${serverAddress})`);
}

// On a chain where the server key also deployed the shop (gnodev), it adds
// the catalogue itself. Elsewhere the admin adds it with AddItem.
async function ensureCatalogue(signer: KeySigner) {
  const admin = (await reader.qeval(config.shopPath, "Admin()")).match(/"(g1[0-9a-z]+)"/)?.[1] ?? "";
  const existing = new Set((JSON.parse(qevalString(await reader.qeval(config.shopPath, 'CatalogJSON("")'))) as ChainCatalog).items.map((i) => i.id));
  const calls = catalogueCalls(existing);
  if (calls.length === 0) return;
  if (admin !== serverAddress) {
    console.warn(`shop: ${calls.length} items are missing from ${config.shopPath}; the admin adds them with AddItem`);
    return;
  }
  for (let i = 0; i < calls.length; i += 10) {
    const batch = calls.slice(i, i + 10).map((args) => ({ func: "AddItem", args }));
    await queue.enqueue("Add shop items", () => signer.callMany(config.shopPath, batch, { gasWanted: CATALOGUE_GAS }));
  }
  console.log(`shop: added ${calls.length} items to ${config.shopPath}`);
}

// On a chain where the server key also deployed the campaign (gnodev), it adds
// the first campaign itself. Elsewhere the admin adds it with AddChapter and
// AddLevel; until then the server plays its own copy.
async function ensureCampaign(signer: KeySigner) {
  const admin = (await reader.qeval(config.campaignPath, "Admin()")).match(/"(g1[0-9a-z]+)"/)?.[1] ?? "";
  const now = JSON.parse(qevalString(await reader.qeval(config.campaignPath, "LevelsJSON()"))) as { chapters: string[]; levels: LevelDef[] };
  const calls = campaignCalls(now);
  if (calls.length === 0) return;
  if (admin !== serverAddress) {
    console.warn(`campaign: ${calls.length} chapters and levels of ${config.campaignPath} differ from the server's; the admin adds or sets them`);
    return;
  }
  for (let i = 0; i < calls.length; i += 6) {
    const batch = calls.slice(i, i + 6);
    await queue.enqueue("Add story levels", () => signer.callMany(config.campaignPath, batch, { gasWanted: CAMPAIGN_GAS }));
  }
  campaign.forget();
  console.log(`campaign: added or set ${calls.length} chapters and levels in ${config.campaignPath}`);
}

/** Connects to the chain; the game runs without it, and results wait until it answers. */
async function connectChain(): Promise<void> {
  const p = await GnoJSONRPCProvider.create(config.rpcUrl);
  wallet.connect(p);
  const signer = await KeySigner.fromMnemonic(mnemonic!, config.rpcUrl, { defaultGasWanted: config.recordGas, feePerGas: config.feePerGas });
  await ensureServerRole();
  await ensureCatalogue(signer).catch((err) => console.warn(`shop: ${err instanceof Error ? err.message : String(err)}`));
  await ensureCampaign(signer).catch((err) => console.warn(`campaign: ${err instanceof Error ? err.message : String(err)}`));
  const results = new ResultRecorder({
    games,
    reader,
    signer,
    gasWanted: (m) => (m.format === Format.Teams ? config.recordGas2v2 : config.recordGas),
    accounts,
    onRecorded: (addresses, chainPlayerIds) => {
      addresses.forEach((a, i) => {
        void profiles.refresh(a);
        if (chainPlayerIds[i]) challenges.learn(chainPlayerIds[i]!, a);
      });
      rankings.forget();
    },
  });
  provider = p;
  chainSigner = signer;
  recordResults = () => queue.enqueue("Record results", () => results.run());
  console.log(`chain ${config.rpcUrl}: results go to ${config.gamePath}`);
}

// ── Sign-in by email (accounts.ts) ──

const accounts = new EmailAccounts({
  store,
  appUrl: config.appUrl,
  send: mailer({ apiKey: config.brevoKey, from: config.mailFrom }),
  chain: {
    playerIdOf: (address) => reader.playerIdOf(address),
    markOf: async (address) => Number(qevalValues(await reader.qeval(config.playersPath, `MarkOf("${address}")`))[0]?.[0] ?? 0),
    bind: async (playerId, address) => {
      const signer = chainSigner;
      if (!signer) throw new HttpError(503, "the chain cannot be reached; try again in a minute");
      await queue.enqueue("Bind address", () =>
        signer.callMany(config.playersPath, [
          { func: "MarkGuest", args: [address] },
          { func: "BindAddress", args: [String(playerId), address] },
        ], { gasWanted: BIND_GAS }),
      );
      const id = await reader.playerIdOf(address);
      if (id === null) throw new Error("the address was not bound");
      return id;
    },
  },
});
const signinsByIp = new Map<string, number[]>();
const demoBuysByIp = new Map<string, number[]>();

const grantsByIp = new Map<string, number[]>();
const granting = new Map<string, Promise<{ status: number; body: unknown }>>();

function recentCount(byIp: Map<string, number[]>, ip: string, windowMs: number): number[] {
  const recent = (byIp.get(ip) ?? []).filter((t) => t > Date.now() - windowMs);
  byIp.set(ip, recent);
  return recent;
}

/** Funds a guest key for what costs GNOT (skins, later). Requests for the same address share one grant. */
function faucet(address: string, ip: string): Promise<{ status: number; body: unknown }> {
  const running = granting.get(address);
  if (running) return running;
  const p = grant(address, ip).finally(() => granting.delete(address));
  granting.set(address, p);
  return p;
}

async function grant(address: string, ip: string): Promise<{ status: number; body: unknown }> {
  if (!provider) return { status: 503, body: { error: "the chain cannot be reached; try again later" } };
  let balance = 0;
  try {
    balance = await provider.getBalance(address, "ugnot");
  } catch {
    balance = 0; // an account the chain has never seen
  }
  if (balance >= config.topUpBelow) return { status: 200, body: { granted: 0, balance } };
  const recent = recentCount(grantsByIp, ip, 24 * 3600_000);
  if (recent.length >= config.grantsPerIpPerDay) return { status: 429, body: { error: "too many grants from this network today" } };
  // Mark first: an address that already has a player cannot be marked.
  if ((await reader.playerIdOf(address)) === null) {
    try {
      await callPlayers("MarkGuest", [address]);
    } catch (err) {
      console.warn("MarkGuest failed:", err instanceof Error ? err.message : err);
    }
  }
  await transfer(address, config.grant);
  recent.push(Date.now());
  return { status: 200, body: { granted: config.grant, balance: balance + config.grant } };
}

// ── HTTP ──

const fillsByIp = new Map<string, number[]>();
const requestsByAddress = new Map<string, number[]>();

/** At most 40 requests in 5 seconds from one player: a tap sends at most one every second or so. */
function allowRequest(address: string): boolean {
  const recent = recentCount(requestsByAddress, address, 5_000);
  if (recent.length >= 40) return false;
  recent.push(Date.now());
  return true;
}

class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type, authorization",
    "cache-control": "no-store",
  });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new HttpError(413, "body too large");
  }
  try {
    return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    throw new HttpError(400, "the body is not JSON");
  }
}

const ipOf = (req: IncomingMessage) =>
  (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "";

function caller(req: IncomingMessage): string {
  const address = sessions.addressOf(req.headers.authorization);
  if (!address) throw new HttpError(401, "open a session first");
  if (!allowRequest(address)) throw new HttpError(429, "too many requests; slow down");
  return address;
}

const num = (x: unknown) => (typeof x === "number" ? x : Number.NaN);

async function route(req: IncomingMessage): Promise<[number, unknown]> {
  const url = new URL(req.url ?? "/", "http://local");
  const path = url.pathname;
  const get = req.method === "GET";
  const post = req.method === "POST";
  let m: RegExpMatchArray | null;

  if (get && path === "/health") {
    return [200, { ok: true, server: serverAddress, chain: provider !== null, bots: pool.size, botsBusy: pool.busy, toRecord: games.toRecord().length }];
  }
  if (post && path === "/session") {
    const out = await sessions.open(await readJson(req));
    if ("error" in out) return [401, out];
    await homes.settle(out.address);
    void profiles.refresh(out.address);
    return [200, { token: out.token, playerId: games.player(out.address).id }];
  }
  if (post && path === "/auth/email/start") {
    const me = caller(req);
    if (!config.brevoKey && !config.dev) return [503, { error: "sign-in by email is not set up on this server yet" }];
    const recent = recentCount(signinsByIp, ipOf(req), 3600_000);
    if (recent.length >= config.signinsPerIpPerHour) return [429, { error: "too many sign-in emails from this network; try again later" }];
    const out = await accounts.start(me, (await readJson(req)).email);
    if ("error" in out) return [out.status, { error: out.error }];
    recent.push(Date.now());
    // Without an email service, in development, the app shows the link itself.
    return [200, { sent: true, ...(config.dev && !config.brevoKey ? { devLink: out.link } : {}) }];
  }
  if (post && path === "/auth/email/finish") {
    const me = caller(req);
    const out = await accounts.finish(me, (await readJson(req)).token);
    if ("error" in out) return [out.status, { error: out.error }];
    await homes.settle(me);
    void profiles.refresh(me);
    return [200, { email: out.email }];
  }
  if (get && path === "/me") {
    const me = caller(req);
    profiles.refreshSoon(me);
    return [200, { playerId: games.player(me).id, address: me, ...profiles.get(me), raceLevels, heroLevels, avatarLevels }];
  }
  if (get && path === "/ranking") {
    const me = caller(req);
    const board = Number(url.searchParams.get("board") ?? 0);
    if (!(Number.isInteger(board) && board >= 0 && board < rankingBoards)) return [400, { error: "unknown ranking" }];
    try {
      const id = await chainIdOf(me);
      const [top, you] = await Promise.all([rankings.top(board as RankingBoard), id === null ? null : rankings.card(id)]);
      return [200, { ...top, you }];
    } catch (err) {
      console.warn("ranking:", err instanceof Error ? err.message : err);
      return [503, { error: "the ranking cannot be read right now; try again in a moment" }];
    }
  }
  if (get && (path === "/card" || (m = path.match(/^\/cards\/(\d+)$/)))) {
    const me = caller(req);
    try {
      const id = path === "/card" ? await chainIdOf(me) : Number(m![1]);
      if (id === null) {
        // A new email account has no player on chain until its first action: an empty card it can fill.
        if (accounts.pendingOf(me)) return [200, { card: { ...(await rankings.card(0)), ranked: true }, look: challenges.look(me) }];
        return [200, { card: null, look: challenges.look(me) }]; // a guest the chain has not seen yet
      }
      if (path === "/card") challenges.learn(id, me);
      if (url.searchParams.get("fresh") === "1") rankings.forgetCard(id);
      let card = await rankings.card(id);
      // An email account is ranked once its key is bound, at its first action on chain.
      if (path === "/card" && accounts.pendingOf(me)) card = { ...card, ranked: true };
      if (path !== "/card" && card.since === 0) return [404, { error: "no such player" }];
      const owner = path === "/card" ? me : challenges.addressOf(id);
      return [200, { card, look: owner ? challenges.look(owner) : null }];
    } catch (err) {
      console.warn("card:", err instanceof Error ? err.message : err);
      return [503, { error: "the card cannot be read right now; try again in a moment" }];
    }
  }
  if (get && path === "/challenges") return [200, challenges.view(caller(req))];
  if (get && path === "/campaign") return [200, await campaign.view(caller(req))];
  if (post && path === "/campaign/play") {
    const me = caller(req);
    const b = await readJson(req);
    const def = await campaign.opened(me, num(b.level));
    const id = games.createLevel(me, num(b.race) as Race, def);
    await pool.fill(id, def.bot as BotLevel, def.race as Race);
    return [200, { id }];
  }
  if (get && path === "/shop") return [200, await shop.view(caller(req))];
  if (get && path === "/ads") {
    const address = caller(req);
    const ads: AdsView = { mode: config.ads, noAds: config.ads !== "off" && (await shop.noAds(address)) };
    return [200, ads];
  }
  if (post && path === "/shop/demo") {
    const me = caller(req);
    const item = String((await readJson(req)).item ?? "");
    if (recentCount(demoBuysByIp, ipOf(req), 3600_000).length >= config.demoBuysPerIpPerHour) return [429, { error: "too many demo purchases from this network; try again in an hour" }];
    demoBuysByIp.get(ipOf(req))!.push(Date.now());
    // A purchase is kept under the player: the key of an email account is bound first.
    await accounts.ensureBound(me);
    return [200, await shop.demoBuy(me, item)];
  }
  if (post && path === "/shop/nuggets") return [200, await shop.buyWithNuggets(caller(req), String((await readJson(req)).item ?? ""))];
  if (post && path === "/shop/refresh") return [200, await shop.view(caller(req))];
  if (post && path === "/shop/wear") {
    const me = caller(req);
    const b = await readJson(req);
    return [200, await shop.wear(me, String(b.category ?? ""), String(b.item ?? ""))];
  }
  if (get && (m = path.match(/^\/challenges\/match\/(\d+)$/))) {
    const report = challenges.report(caller(req), Number(m[1]));
    return report ? [200, report] : [404, { error: "this match is not counted yet" }];
  }
  if (post && path === "/challenges/chest") return [200, challenges.openChest(caller(req))];
  if (post && path === "/looks/buy") return [200, challenges.buy(caller(req), String((await readJson(req)).look ?? ""))];
  if (post && path === "/looks/wear") {
    const b = await readJson(req);
    const kind = b.kind === "title" ? "title" : b.kind === "frame" ? "frame" : null;
    if (!kind) return [400, { error: "a look is a frame or a title" }];
    return [200, challenges.wear(caller(req), String(b.look ?? ""), kind)];
  }
  if (get && path === "/names/check") {
    const me = caller(req);
    const read = async (expr: string) => qevalValues(await reader.qeval(config.playersPath, expr));
    return [200, await checkName(read, url.searchParams.get("name") ?? "", await chainIdOf(me))];
  }
  if (post && path === "/card/gas") {
    const me = caller(req);
    if (!provider) return [503, { error: "the chain cannot be reached right now" }];
    // The key of an email account is bound to its player before it signs the card.
    if (accounts.pendingOf(me)) {
      await accounts.ensureBound(me);
      rankings.forget();
    }
    const id = await reader.playerIdOf(me);
    const card = id === null ? null : await rankings.card(id);
    if (!card?.ranked) return [403, { error: "sign in to choose a name and an avatar" }];
    try {
      return [200, await topUps.topUp(me, saveNeeds(card))];
    } catch (err) {
      if (err instanceof TopUpRefused) return [429, { error: err.message }];
      throw err;
    }
  }
  if (path === "/queue" || path === "/queue/leave") {
    const me = caller(req);
    if (get) return [200, matchQueue.status(me)];
    if (path === "/queue/leave") {
      matchQueue.leave(me);
      return [200, { status: "none" }];
    }
    const b = await readJson(req);
    const format = num(b.format), length = num(b.length), race = num(b.race);
    if (![0, 1].includes(format) || ![0, 1, 2].includes(length) || ![0, 1, 2, 3].includes(race)) return [400, { error: "unknown format, length or race" }];
    if (!offeredLengths.includes(length as Length)) return [400, { error: "matches last 4 or 8 minutes for now" }];
    const locked = raceLocked(profiles.get(me).level, race);
    if (locked) return [409, { error: locked }];
    // Ranked players meet ranked players first: signed in, and at level 5.
    const id = await chainIdOf(me).catch(() => null);
    const card = id === null ? null : await rankings.card(id).catch(() => null);
    const ranked = (!!card?.ranked || accounts.pendingOf(me) !== null) && profiles.get(me).level >= 5;
    return [200, matchQueue.join(me, format as Format, length as Length, race as Race, ranked)];
  }
  if (get && path === "/matches/open") return [200, games.openMatches()];
  if (get && (m = path.match(/^\/matches\/(\d+)\/journal$/))) {
    const out = games.journal(Number(m[1]));
    return out ? [200, out] : [409, { error: "the journal is published once the match is settled" }];
  }
  if (get && (m = path.match(/^\/matches\/(\d+)$/))) return [200, games.view(Number(m[1]))];
  if (get && (m = path.match(/^\/players\/(\d+)\/matches$/))) return [200, games.playerMatches(Number(m[1]))];
  if (get && (m = path.match(/^\/players\/of\/(g1[0-9a-z]{38})$/))) return [200, { playerId: games.playerOf(m[1]!)?.id ?? null }];
  if (get && path === "/stats/clicks") {
    const id = Number(url.searchParams.get("match"));
    if (!(id > 0)) return [400, { error: "invalid match id" }];
    return [200, { matchId: id, clicks: clickStats.forMatch(id) }];
  }

  if (post && path === "/matches") {
    const me = caller(req);
    const b = await readJson(req);
    return [200, { id: games.create(me, num(b.format) as Format, num(b.length) as Length, num(b.race) as Race) }];
  }
  if (post && (m = path.match(/^\/matches\/(\d+)\/(join|race|leave|moves)$/))) {
    const me = caller(req);
    const id = Number(m[1]);
    const b = await readJson(req);
    switch (m[2]) {
      case "join":
        games.join(id, me, num(b.race) as Race, b.team === undefined ? -1 : num(b.team));
        return [200, {}];
      case "race":
        games.changeRace(id, me, num(b.race) as Race);
        return [200, {}];
      case "leave":
        games.leave(id, me);
        return [200, {}];
      default:
        return [200, { results: games.play(id, me, b.moves as Move[]) }];
    }
  }
  if (post && path === "/bots/fill") {
    caller(req);
    const b = await readJson(req);
    const id = num(b.matchId);
    if (!(id > 0)) return [400, { error: "invalid match id" }];
    const recent = recentCount(fillsByIp, ipOf(req), 3600_000);
    if (recent.length >= config.fillsPerIpPerHour) return [429, { error: "too many bot requests from this network" }];
    recent.push(Date.now());
    const level = b.level === undefined ? BotLevel.Normal : num(b.level);
    if (level !== BotLevel.Easy && level !== BotLevel.Normal && level !== BotLevel.Hard) return [400, { error: "unknown bot level" }];
    return [200, { added: await pool.fill(id, level) }];
  }
  if (post && path === "/stats/clicks") {
    const out = clickStats.record(caller(req), await readJson(req));
    return [out.status, out.body];
  }
  if (post && path === "/faucet") {
    const b = await readJson(req);
    const address = String(b.address ?? "");
    if (!addressPattern.test(address)) return [400, { error: "invalid address" }];
    const out = await faucet(address, ipOf(req));
    return [out.status, out.body];
  }
  return [404, { error: "not found" }];
}

const server = createServer(async (req, res) => {
  if (req.method === "OPTIONS") return send(res, 204, {});
  try {
    const [status, body] = await route(req);
    send(res, status, body);
  } catch (err) {
    if (err instanceof HttpError) return send(res, err.status, { error: err.message });
    if (err instanceof NotFound) return send(res, 404, { error: err.message });
    if (isGameError(err) || err instanceof ChallengeError || err instanceof ShopError || err instanceof CampaignError) return send(res, 409, { error: (err as Error).message });
    if (err instanceof Error && /bot|lobby/.test(err.message)) return send(res, 409, { error: err.message });
    console.error(err);
    send(res, 500, { error: "server error" });
  }
});

// ── Clocks ──

await pool.init();
setInterval(() => pool.tick(), 1500);
setInterval(() => void matchQueue.tick().catch((err) => console.warn("queue:", err instanceof Error ? err.message : err)), 1000);
setInterval(() => {
  const settled = games.sweep();
  if (settled.length > 0) console.log(`settled ${settled.map((id) => `#${id}`).join(", ")}`);
  void recordResults?.().catch((err) => console.warn("results:", err instanceof Error ? err.message : err));
}, 2000);

async function keepConnecting() {
  try {
    await connectChain();
  } catch (err) {
    console.warn(`chain not reachable (${err instanceof Error ? err.message : err}); the game runs, results wait`);
    setTimeout(keepConnecting, 30_000).unref();
  }
}
void keepConnecting();

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    games.flush();
    process.exit(0);
  });
}

server.listen(config.port, () => console.log(`server ${serverAddress} on :${config.port}, ${pool.size} bots ready`));

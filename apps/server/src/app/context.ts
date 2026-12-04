// The King of the Mine server, put together: the
// referee of the matches (game/), which cost the players nothing, the bots
// that fill empty seats (bot/), the results sent to the chain by the server
// key (results.ts), the accounts, challenges, story and shop, and the data
// they keep in Postgres (db/). The HTTP routes are in the controllers (app/).
//
// Configuration, from the environment:
//   DATABASE_URL     Postgres                         (required unless DEV=1: then the database of `make db`)
//   RPC_URL          JSON-RPC of the node             (default http://127.0.0.1:26657)
//   SERVER_MNEMONIC  seed of the server key           (required unless DEV=1)
//   DEV=1            use the public gnodev test key, for a local chain only: the
//                    server refuses to start with it on any other chain, since it
//                    also shows sign-in links in the app when there is no Brevo key
//   TRUST_PROXY      how many proxies in front of the server rewrite X-Forwarded-For
//                    (default 0: the limits per network read the connection's address)
//   TOPUP_UGNOT_PER_DAY  the most GNOT sent to players' keys for their cards in a day,
//                    all keys together, in ugnot (default 5000000: 5 GNOT)
//   GAME_PATH, PLAYERS_PATH, SHOP_PATH, CAMPAIGN_PATH (defaults: the v1 realms)
//   PORT             HTTP port                        (default 8787)
//   FEE_PER_GAS      ugnot per gas                    (default 0.001)
//   RECORD_GAS       gas asked to record a 1v1        (default 30000000; measured 19.0 M with a new bot)
//   RECORD_GAS_2V2   gas asked to record a 2v2        (default 50000000; measured 30.6 M with two new bots)
//   BOTS             how many bots may play at once   (default 24)
//   DATA_DIR         the bots' keys, secrets kept out of the database (default .data)
//   APP_URL          the app, where sign-in links lead  (default http://localhost:5173)
//   BREVO_API_KEY    sends sign-in emails; without it, links only go to the log (DEV=1 only)
//   MAIL_FROM        the sender of sign-in emails
//   SHOP_DEMO=0      closes the demo payment page; ADS=off plays no ad between matches

import { ChainReader, Format, KeySigner, TxQueue, qevalString, qevalValues, type AdsView, type KeyValueStorage, type LevelDef, type RealmCall } from "@clickerwars/core";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { EmailAccounts, mailer } from "../accounts.ts";
import { Sessions } from "../auth.ts";
import { BotPool } from "../bot/pool.ts";
import { Campaign, campaignCalls } from "../campaign.ts";
import { TopUps } from "../cards.ts";
import { Challenges } from "../challenges.ts";
import { openStorage } from "../db/storage.ts";
import { Friends, Presence, type FriendViewDeps } from "../friends.ts";
import { Games } from "../game/games.ts";
import { Homes } from "../homes.ts";
import { Queue } from "../matchmaking.ts";
import { Profiles } from "../progression.ts";
import { Rankings } from "../ranking.ts";
import { ResultRecorder, chainXP } from "../results.ts";
import { Shop, catalogueCalls, type ChainCatalog } from "../shop.ts";
import { ClickStats } from "../stats.ts";
import { FileStorage } from "../storage.ts";
import { HttpError, isLocalUrl } from "./http.ts";

// The well-known gnodev test1 seed (gno.land/pkg/integration DefaultAccount_Seed).
const devSeed =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

// Gas asked for the server's other transactions, about twice what they used
// on gnodev: fees are paid on the gas asked, not on the gas used.
/** The first bind of an email account's key: MarkGuest and BindAddress, 6.3 to 8.5 M used. */
const BIND_GAS = 15_000_000;
/** The experience a player gained off chain, sent before they save their card (CarryXP alone). */
const CARRY_GAS = 15_000_000;
/** A grant of the shop after a demo payment: 5.8 to 7.6 M used. */
const GRANT_GAS = 15_000_000;
/** Ten items of the shop's catalogue: 7.7 to 11.8 M used. */
const CATALOGUE_GAS = 25_000_000;
/** Gas for a batch of campaign chapters and levels, added by the server on gnodev. */
const CAMPAIGN_GAS = 30_000_000;

const env = process.env;
export const config = {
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
  // Proxies in front of the server that write X-Forwarded-For; 0 trusts none (http.ts, ipOf).
  trustProxy: Number(env.TRUST_PROXY ?? 0),
  // The GNOT sent to keys for their cards (cards.ts): a few times a day per key and per network, and this much a day in all.
  topUpsPerIpPerDay: env.DEV === "1" ? 1000 : 10,
  topUpBudgetPerDay: Number(env.TOPUP_UGNOT_PER_DAY ?? 5_000_000),
  port: Number(env.PORT ?? 8787),
  feePerGas: Number(env.FEE_PER_GAS ?? 0.001),
  recordGas: Number(env.RECORD_GAS ?? 30_000_000),
  recordGas2v2: Number(env.RECORD_GAS_2V2 ?? 50_000_000),
  bots: Number(env.BOTS ?? 24),
  dataDir: env.DATA_DIR ?? ".data",
  databaseUrl: env.DATABASE_URL ?? (env.DEV === "1" ? "postgres://clickerwars:clickerwars@localhost:5432/clickerwars" : ""),
  fillsPerIpPerHour: env.DEV === "1" ? 1000 : 20,
  dev: env.DEV === "1",
  appUrl: (env.APP_URL ?? "http://localhost:5173").replace(/\/$/, ""),
  brevoKey: env.BREVO_API_KEY,
  mailFrom: env.MAIL_FROM,
  signinsPerIpPerHour: env.DEV === "1" ? 1000 : 5,
};

/** Builds the server: opens Postgres, reads its data, makes the referee, the bots, the accounts and the rest. */
export async function createContext() {
  // DEV=1 signs with gnodev's public key and hands sign-in links to the app: only ever on a chain of this machine.
  if (config.dev && !isLocalUrl(config.rpcUrl)) throw new Error(`DEV=1 is for a local chain only, and RPC_URL is ${config.rpcUrl}: remove DEV and set SERVER_MNEMONIC`);
  const mnemonic = env.SERVER_MNEMONIC ?? (env.DEV === "1" ? devSeed : undefined);
  if (!mnemonic) throw new Error("SERVER_MNEMONIC is required (or DEV=1 on a local chain)");
  if (!config.databaseUrl) throw new Error("DATABASE_URL is required (or DEV=1 with the database of `make db`)");
  const storage = await openStorage(config.databaseUrl);

  // ── The matches ──

  const store = storage.kv;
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

  // The server counts every player's experience, under their home; the chain gets that of the players on chain.
  const profiles = new Profiles(store, (address) => homes.of(address));
  // A signed-in player saves their name and avatar themselves: the server sends their key the GNOT it costs.
  const topUps = new TopUps(
    {
      balance: (address) => (provider ? provider.getBalance(address, "ugnot") : Promise.resolve(0)),
      send: async (address, ugnot) => void (await transfer(address, ugnot)),
    },
    3,
    config.topUpBudgetPerDay,
  );

  // "Find a player": players who want the same match meet; bots fill the seats after a while.
  const matchQueue = new Queue(
    {
      create: (address, format, length, race) => games.create(address, format, length, race),
      join: (id, address, race, team) => games.join(id, address, race, team),
      fillWithBots: (id) => pool.fill(id),
      ranked: (id) => games.recordOnChain(id),
      busy: (address) => games.busy(address),
    },
    () => games.clock(),
  );

  // The rankings live on chain too; the server keeps each answer a few seconds.
  const rankings = new Rankings(async (expr) => qevalString(await reader.qeval(config.gamePath, expr)));
  const games = new Games(storage.games, undefined, (address) => profiles.get(address).level);
  const sessions = new Sessions(store);
  // Every key of a player keeps its progress here under one home: another device or a sign-in by email finds it.
  const homes = new Homes({
    store: store,
    chainIdOf,
    accountHome: (address) => accounts.pendingOf(address)?.home ?? "",
  });
  const home = (address: string) => homes.of(address);
  // One match at a time per player, on all their keys.
  games.holderOf = home;
  // Friends: kept here, by number on chain; who is in the app, noted at each request of a session.
  const friends = new Friends(store, () => games.clock());
  const presence = new Presence(() => games.clock());
  /** A key's player on chain, kept once found: it never changes. */
  const knownIds = new Map<string, number>();
  async function chainIdKept(address: string): Promise<number | null> {
    const kept = knownIds.get(address);
    if (kept !== undefined) return kept;
    const id = await chainIdOf(address);
    if (id !== null) knownIds.set(address, id);
    return id;
  }
  /** The player of the chain who holds a name, or null. */
  async function nameOwner(name: string): Promise<number | null> {
    const [owner, held] = qevalValues(await reader.qeval(config.playersPath, `NameOwner(${JSON.stringify(name.slice(0, 40))})`));
    return held?.[0] === "true" && owner ? Number(owner[0]) : null;
  }
  const friendDeps: FriendViewDeps = {
    friends,
    presence,
    clock: () => games.clock(),
    card: (id) => rankings.card(id),
    playingNow: (address) => games.playingNow(address),
    invitesFor: (id) => games.invitesFor(id),
  };
  // The bots' keys are secrets: in the data folder, never in the database; the rest of the bots' data in Postgres.
  const botKeys = new FileStorage(`${config.dataDir}/bots.json`);
  const botStore: KeyValueStorage = {
    get: (k) => (k === "bots.keys" ? botKeys : store).get(k),
    set: (k, v) => (k === "bots.keys" ? botKeys : store).set(k, v),
    remove: (k) => (k === "bots.keys" ? botKeys : store).remove(k),
  };
  const pool = new BotPool(games, botStore, config.bots);
  // Challenges, badges and nuggets: kept by the server, counted when a match is settled.
  const challenges = new Challenges({
    store: store,
    clock: () => games.clock(),
    levelOf: (address) => profiles.get(address).level,
    botLevelOf: (id) => pool.levelOf(id),
    home,
  });
  // The story mode: the levels on chain, the stars here.
  const campaign = new Campaign({
    store: store,
    challenges,
    readChain: async () => qevalString(await reader.qeval(config.campaignPath, "LevelsJSON()")),
    realm: config.campaignPath,
    clock: () => games.clock(),
    home,
  });
  // Once a lobby is full, each seat keeps the player the chain knows for its
  // key: a loser who detaches the key during the match (RevokeKey) cannot
  // move the result away. A chain that does not answer leaves the
  // seats as they are.
  games.onFull = (m) =>
    void (async () => {
      for (const s of m.seats) {
        if (s.bot || s.chainId !== undefined) continue;
        const id = await reader.playerIdOf(s.address).catch(() => null);
        if (id !== null) games.freezeChainId(m.id, s.address, id);
      }
    })();
  // A story level counts for the story only: no daily challenge, no experience, no result on chain.
  games.onSettle = (m) => {
    if (m.level) return campaign.settle(m);
    challenges.settle(m);
    profiles.settle(m);
  };
  // The shop: premium items on chain, the rest and what each player wears here.
  const shop = new Shop({
    store: store,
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
        grantDiamonds: async (address, pack, payment) =>
          void (await queue.enqueue("Grant diamonds", () =>
            signer.callMany(config.shopPath, [{ func: "GrantDiamonds", args: [address, pack, String(payment)] }], { gasWanted: GRANT_GAS, simulate: true }),
          )),
        buyFor: async (address, item) =>
          void (await queue.enqueue("Buy a shop item", () =>
            signer.callMany(config.shopPath, [{ func: "BuyFor", args: [address, item] }], { gasWanted: GRANT_GAS, simulate: true }),
          )),
      };
    },
    shopPath: config.shopPath,
    demo: config.shopDemo,
    clock: () => games.clock(),
    home,
  });
  games.seatExtras = (address) => shop.seatExtras(address);
  const clickStats = new ClickStats(store, (id, address) => {
    try {
      return games.match(id).seats.some((s) => s.address === address);
    } catch {
      return false;
    }
  });

  // ── The chain: results, marks, transfers ──

  const queue = new TxQueue(); // the server key sends one transaction at a time
  const wallet = await GnoWallet.fromMnemonic(mnemonic);
  const serverAddress = await wallet.getAddress();
  let provider: GnoJSONRPCProvider | null = null;
  let chainSigner: KeySigner | null = null;
  /** Sends the results not on chain yet; null until the chain answers. Shares the server key's queue with its other transactions. */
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
  // the packs and the catalogue itself. Elsewhere the admin adds them with
  // AddPack and AddItem.
  async function ensureCatalogue(signer: KeySigner) {
    const admin = (await reader.qeval(config.shopPath, "Admin()")).match(/"(g1[0-9a-z]+)"/)?.[1] ?? "";
    const catalog = JSON.parse(qevalString(await reader.qeval(config.shopPath, 'CatalogJSON("")'))) as ChainCatalog;
    const existing = new Set([...catalog.packs, ...catalog.items].map((i) => i.id));
    const calls = catalogueCalls(existing);
    if (calls.length === 0) return;
    if (admin !== serverAddress) {
      console.warn(`shop: ${calls.length} packs and items are missing from ${config.shopPath}; the admin adds them with AddPack and AddItem`);
      return;
    }
    for (let i = 0; i < calls.length; i += 10) {
      const batch = calls.slice(i, i + 10);
      await queue.enqueue("Add shop items", () => signer.callMany(config.shopPath, batch, { gasWanted: CATALOGUE_GAS, simulate: true }));
    }
    console.log(`shop: added ${calls.length} packs and items to ${config.shopPath}`);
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
      await queue.enqueue("Add story levels", () => signer.callMany(config.campaignPath, batch, { gasWanted: CAMPAIGN_GAS, simulate: true }));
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
      carry: profiles,
      onRecorded: (addresses, chainPlayerIds) => {
        addresses.forEach((a, i) => {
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
        // The experience the player gained off chain goes on chain with their key.
        const carry = await xpToCarry(address, playerId);
        const calls: RealmCall[] = [
          { func: "MarkGuest", args: [address] },
          { func: "BindAddress", args: [String(playerId), address] },
        ];
        if (carry > 0) calls.push({ pkgPath: config.gamePath, func: "CarryXP", args: [address, String(carry)] });
        await queue.enqueue("Bind address", () => signer.callMany(config.playersPath, calls, { gasWanted: BIND_GAS, simulate: true }));
        const id = await reader.playerIdOf(address);
        if (id === null) throw new Error("the address was not bound");
        return id;
      },
    },
  });

  /**
   * The experience of a player that the chain does not have yet:
   * what the server counted, less what waits in results not on chain yet
   * (each carries its own), less what the chain has. Only ranked matches go
   * on chain: the others' experience goes this way.
   */
  async function xpToCarry(address: string, playerId: number): Promise<number> {
    const home = profiles.homeOf(address);
    const waiting = games
      .toRecord()
      .flatMap((m) => m.seats)
      .filter((s) => !s.bot && profiles.homeOf(s.address) === home)
      .reduce((n, s) => n + (s.xp ?? 0), 0);
    return profiles.get(address).xp - waiting - (playerId ? await chainXP(reader, playerId) : 0);
  }

  /** Sends the chain the experience a player gained off chain, before they save their card: SetAvatar checks their level there. */
  async function carryXP(address: string): Promise<void> {
    const signer = chainSigner;
    if (!signer) return;
    await queue.enqueue("Carry experience", async () => {
      const id = await reader.playerIdOf(address);
      if (id === null) return;
      const xp = await xpToCarry(address, id);
      if (xp <= 0) return;
      const res = await signer.callMany(config.gamePath, [{ func: "CarryXP", args: [address, String(xp)] }], { gasWanted: CARRY_GAS, simulate: true });
      console.log(`${xp} XP of player ${id} carried on chain at height ${res.height} (${res.gasUsed} gas)`);
    });
  }

  const signinsByIp = new Map<string, number[]>();
  const demoBuysByIp = new Map<string, number[]>();

  function recentCount(byIp: Map<string, number[]>, ip: string, windowMs: number): number[] {
    const recent = (byIp.get(ip) ?? []).filter((t) => t > Date.now() - windowMs);
    byIp.set(ip, recent);
    return recent;
  }

  // ── Limits of the HTTP routes ──

  const fillsByIp = new Map<string, number[]>();
  const topUpsByIp = new Map<string, number[]>();
  const requestsByAddress = new Map<string, number[]>();

  /** At most 40 requests in 5 seconds from one player: a tap sends at most one every second or so. */
  function allowRequest(address: string): boolean {
    const recent = recentCount(requestsByAddress, address, 5_000);
    if (recent.length >= 40) return false;
    recent.push(Date.now());
    return true;
  }


  // ── Clocks ──

  let started = false;
  /** Starts the clocks: the bots, the matchmaking, the settling of matches and the results sent to the chain. */
  async function start() {
    if (started) return;
    started = true;
    await pool.init();
    setInterval(() => pool.tick(), 1500);
    setInterval(() => void matchQueue.tick().catch((err) => console.warn("queue:", err instanceof Error ? err.message : err)), 1000);
    setInterval(() => {
      const settled = games.sweep();
      if (settled.length > 0) console.log(`settled ${settled.map((id) => `#${id}`).join(", ")}`);
      void recordResults?.().catch((err) => console.warn("results:", err instanceof Error ? err.message : err));
    }, 2000);
    const keepConnecting = async () => {
      try {
        await connectChain();
      } catch (err) {
        console.warn(`chain not reachable (${err instanceof Error ? err.message : err}); the game runs, results wait`);
        setTimeout(() => void keepConnecting(), 30_000).unref();
      }
    };
    void keepConnecting();
  }

  /** Saves the matches and writes to Postgres what is left, before the process exits. */
  async function stop() {
    games.flush();
    await storage.close();
  }

  return {
    config,
    serverAddress,
    /** The chain's provider, null until the chain answers. */
    get provider() {
      return provider;
    },
    reader,
    games,
    pool,
    sessions,
    homes,
    profiles,
    topUps,
    matchQueue,
    rankings,
    challenges,
    campaign,
    shop,
    clickStats,
    accounts,
    carryXP,
    chainIdOf,
    chainIdKept,
    /** A key's player on chain, when the server already found it; no chain read. */
    knownChainId: (address: string) => knownIds.get(address),
    nameOwner,
    friends,
    presence,
    friendDeps,
    recentCount,
    allowRequest,
    limits: { signinsByIp, demoBuysByIp, fillsByIp, topUpsByIp },
    start,
    stop,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

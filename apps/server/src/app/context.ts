// The King of the Mine server, put together: the referee
// (game/), the bots (bot/), the results sent to the chain (results.ts), the accounts,
// challenges, story and shop, and Postgres (db/). The routes are in controllers/.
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

import { ChainReader, Format, KeySigner, TxQueue, qevalValues, readJSON, readString, type AdsView, type KeyValueStorage, type RealmCall } from "@clickerwars/core";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { EmailAccounts, mailer } from "../accounts.ts";
import { Sessions } from "../auth.ts";
import { BotPool } from "../bot/pool.ts";
import { Campaign } from "../campaign.ts";
import { TopUps } from "../cards.ts";
import { Challenges } from "../challenges.ts";
import { openStorage } from "../db/storage.ts";
import { messageOf } from "../errors.ts";
import { Friends, Presence, type FriendViewDeps } from "../friends.ts";
import { Games } from "../game/games.ts";
import { Homes } from "../homes.ts";
import { Queue } from "../matchmaking.ts";
import { Profiles } from "../progression.ts";
import { Rankings } from "../ranking.ts";
import { ResultRecorder, xpToCarry } from "../results.ts";
import { ensureCampaign, ensureCatalogue, ensureServerKey, realmPaths, type Admin } from "../setup.ts";
import { Shop, type ChainCatalog } from "../shop.ts";
import { ClickStats } from "../stats.ts";
import { FileStorage } from "../storage.ts";
import { HttpError, isLocalUrl } from "./http.ts";
import { RateLimit } from "./limits.ts";

// The well-known gnodev test1 seed (gno.land/pkg/integration DefaultAccount_Seed).
const devSeed =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

// Gas asked, about twice what was used on gnodev.
/** The first bind of an email account's key: MarkGuest and BindAddress, 6.3 to 8.5 M used. */
const BIND_GAS = 15_000_000;
/** The experience a player gained off chain, sent before they save their card (CarryXP alone). */
const CARRY_GAS = 15_000_000;
/** A grant of the shop after a demo payment: 5.8 to 7.6 M used. */
const GRANT_GAS = 15_000_000;

const env = process.env;
export const config = {
  rpcUrl: env.RPC_URL ?? "http://127.0.0.1:26657",
  ...realmPaths,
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
  const rankings = new Rankings((expr) => readString(reader, config.gamePath, expr));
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
    readChain: () => readString(reader, config.campaignPath, "LevelsJSON()"),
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
          return readJSON<ChainCatalog>(reader, config.shopPath, `CatalogJSON("${at}")`);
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

  function transfer(address: string, ugnot: number) {
    return queue.enqueue("transfer", () =>
      wallet.transferFunds(address, new Map([["ugnot", ugnot]]), TransactionEndpoint.BROADCAST_TX_COMMIT, fee(2_000_000)),
    );
  }

  /** Connects to the chain; the game runs without it, and results wait until it answers. */
  async function connectChain(): Promise<void> {
    const p = await GnoJSONRPCProvider.create(config.rpcUrl);
    wallet.connect(p);
    const signer = await KeySigner.fromMnemonic(mnemonic!, config.rpcUrl, { defaultGasWanted: config.recordGas, feePerGas: config.feePerGas });
    // On gnodev the server key is the realms' admin and sets them up itself (setup.ts).
    const admin: Admin = {
      reader,
      me: serverAddress,
      send: (label, path, calls, gasWanted) => queue.enqueue(label, () => signer.callMany(path, calls, { gasWanted, simulate: true })),
    };
    await ensureServerKey(admin, serverAddress);
    await ensureCatalogue(admin).catch((err) => console.warn(`shop: ${messageOf(err)}`));
    await ensureCampaign(admin)
      .then((changed) => changed && campaign.forget())
      .catch((err) => console.warn(`campaign: ${messageOf(err)}`));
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
        const carry = await xpToCarryOf(address, playerId);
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

  /** The experience of a player that the chain does not have yet. */
  const xpToCarryOf = (address: string, playerId: number) =>
    xpToCarry(reader, (a) => profiles.homeOf(a), { address, counted: profiles.get(address).xp, playerId }, games.toRecord());

  /** Sends the chain the experience a player gained off chain, before they save their card: SetAvatar checks their level there. */
  async function carryXP(address: string): Promise<void> {
    const signer = chainSigner;
    if (!signer) return;
    await queue.enqueue("Carry experience", async () => {
      const id = await reader.playerIdOf(address);
      if (id === null) return;
      const xp = await xpToCarryOf(address, id);
      if (xp <= 0) return;
      const res = await signer.callMany(config.gamePath, [{ func: "CarryXP", args: [address, String(xp)] }], { gasWanted: CARRY_GAS, simulate: true });
      console.log(`${xp} XP of player ${id} carried on chain at height ${res.height} (${res.gasUsed} gas)`);
    });
  }

  // ── Limits of the HTTP routes, by network, and by player for every request ──

  const HOUR = 3600_000;
  const limits = {
    signins: new RateLimit(config.signinsPerIpPerHour, HOUR),
    demoBuys: new RateLimit(config.demoBuysPerIpPerHour, HOUR),
    fills: new RateLimit(config.fillsPerIpPerHour, HOUR),
    topUps: new RateLimit(config.topUpsPerIpPerDay, 24 * HOUR),
    requests: new RateLimit(40, 5_000),
  };

  // ── Clocks ──

  let started = false;
  /** Starts the clocks: the bots, the matchmaking, the settling of matches and the results sent to the chain. */
  async function start() {
    if (started) return;
    started = true;
    await pool.init();
    setInterval(() => pool.tick(), 1500);
    setInterval(() => void matchQueue.tick().catch((err) => console.warn("queue:", messageOf(err))), 1000);
    setInterval(() => {
      const settled = games.sweep();
      if (settled.length > 0) console.log(`settled ${settled.map((id) => `#${id}`).join(", ")}`);
      void recordResults?.().catch((err) => console.warn("results:", messageOf(err)));
    }, 2000);
    const keepConnecting = async () => {
      try {
        await connectChain();
      } catch (err) {
        console.warn(`chain not reachable (${messageOf(err)}); the game runs, results wait`);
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
    limits,
    start,
    stop,
  };
}

export type Context = Awaited<ReturnType<typeof createContext>>;

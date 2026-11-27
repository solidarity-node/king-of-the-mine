// The Clicker Wars server: the faucet, which funds guest keys and marks them
// as guests on chain, the bots that fill
// empty seats, the sweep that settles ended matches, and the click
// statistics, which never go to the chain.
//
// Configuration, from the environment:
//   RPC_URL          JSON-RPC of the node             (default http://127.0.0.1:26657)
//   SERVER_MNEMONIC  seed of the server key           (required unless DEV=1)
//   DEV=1            use the public gnodev test key, for a local chain only
//   GAME_PATH, PLAYERS_PATH                           (defaults: the v1 realms)
//   PORT             HTTP port                        (default 8787)
//   GRANT_UGNOT      amount per grant                 (default 2000000, 2 GNOT)
//   FEE_PER_GAS      ugnot per gas                    (default 0.001)
//   BOTS             size of the bot pool             (default 6)
//   DATA_DIR         where bot keys and secrets live  (default .data)

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { ChainReader, TxQueue, qevalString } from "@clickerwars/core";
import { GnoJSONRPCProvider, GnoWallet } from "@gnolang/gno-js-client";
import { TransactionEndpoint } from "@gnolang/tm2-js-client";
import { BotPool } from "./bot/pool.ts";
import { ClickStats } from "./stats.ts";
import { FileStorage } from "./storage.ts";

// The well-known gnodev test1 seed (gno.land/pkg/integration DefaultAccount_Seed).
const devSeed =
  "source bonus chronic canvas draft south burst lottery vacant surface solve popular case indicate oppose farm nothing bullet exhibit title speed wink action roast";

const env = process.env;
const config = {
  rpcUrl: env.RPC_URL ?? "http://127.0.0.1:26657",
  gamePath: env.GAME_PATH ?? "gno.land/r/nym-clickerwars042/clickerwars/v1",
  playersPath: env.PLAYERS_PATH ?? "gno.land/r/nym-clickerwars042/players",
  port: Number(env.PORT ?? 8787),
  grant: Number(env.GRANT_UGNOT ?? 2_000_000),
  topUpBelow: 500_000,
  // Every local player shares 127.0.0.1: on a dev chain, the limit would stop a
  // two-player test after three top-ups.
  grantsPerIpPerDay: env.DEV === "1" ? 1000 : 3,
  feePerGas: Number(env.FEE_PER_GAS ?? 0.001),
  bots: Number(env.BOTS ?? 6),
  dataDir: env.DATA_DIR ?? ".data",
  fillsPerIpPerHour: 20,
};

const mnemonic = env.SERVER_MNEMONIC ?? (env.DEV === "1" ? devSeed : undefined);
if (!mnemonic) {
  console.error("SERVER_MNEMONIC is required (or DEV=1 on a local chain)");
  process.exit(1);
}

const reader = new ChainReader({ rpcUrl: config.rpcUrl, gamePath: config.gamePath, playersPath: config.playersPath });
const provider = await GnoJSONRPCProvider.create(config.rpcUrl);
const wallet = await GnoWallet.fromMnemonic(mnemonic);
wallet.connect(provider);
const serverAddress = await wallet.getAddress();
const queue = new TxQueue(); // the server key sends one transaction at a time

function fee(gasWanted: number) {
  return { gas_wanted: BigInt(gasWanted), gas_fee: `${Math.ceil(gasWanted * config.feePerGas)}ugnot` };
}

async function callRealm(path: string, func: string, args: string[]) {
  return queue.enqueue(func, () =>
    wallet.callMethod(path, func, args, TransactionEndpoint.BROADCAST_TX_COMMIT, undefined, undefined, fee(30_000_000)),
  );
}

const callPlayers = (func: string, args: string[]) => callRealm(config.playersPath, func, args);

function transfer(address: string, ugnot: number) {
  return queue.enqueue("transfer", () =>
    wallet.transferFunds(address, new Map([["ugnot", ugnot]]), TransactionEndpoint.BROADCAST_TX_COMMIT, fee(2_000_000)),
  );
}

const pool = new BotPool({
  reader,
  rpcUrl: config.rpcUrl,
  feePerGas: config.feePerGas,
  storage: new FileStorage(`${config.dataDir}/state.json`),
  size: config.bots,
  markBot: (address) => callPlayers("MarkBot", [address]),
  fund: transfer,
});

// Settles matches that ended and that no player settled.
async function sweep() {
  const ids = JSON.parse(qevalString(await reader.qeval(config.gamePath, "PendingSettlementsJSON()"))) as number[];
  for (const id of ids) {
    try {
      await callRealm(config.gamePath, "Settle", [String(id)]);
      console.log(`settled match ${id}`);
    } catch (err) {
      console.warn(`settle ${id}: ${err instanceof Error ? err.message : err}`);
    }
  }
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

const grantsByIp = new Map<string, number[]>();
const fillsByIp = new Map<string, number[]>();

function allowFill(ip: string): boolean {
  const hour = Date.now() - 3600_000;
  const recent = (fillsByIp.get(ip) ?? []).filter((t) => t > hour);
  fillsByIp.set(ip, recent);
  if (recent.length >= config.fillsPerIpPerHour) return false;
  recent.push(Date.now());
  return true;
}

function allowIp(ip: string): boolean {
  const day = Date.now() - 24 * 3600_000;
  const recent = (grantsByIp.get(ip) ?? []).filter((t) => t > day);
  grantsByIp.set(ip, recent);
  return recent.length < config.grantsPerIpPerDay;
}

async function balanceOf(address: string): Promise<number> {
  try {
    return await provider.getBalance(address, "ugnot");
  } catch {
    return 0;
  }
}

const granting = new Map<string, Promise<{ status: number; body: unknown }>>();

/** Requests for the same address while a grant runs share its result. */
function faucet(address: string, ip: string): Promise<{ status: number; body: unknown }> {
  const running = granting.get(address);
  if (running) return running;
  const p = grant(address, ip).finally(() => granting.delete(address));
  granting.set(address, p);
  return p;
}

async function grant(address: string, ip: string): Promise<{ status: number; body: unknown }> {
  if (!/^g1[02-9ac-hj-np-z]{38}$/.test(address)) return { status: 400, body: { error: "invalid address" } };
  const balance = await balanceOf(address);
  if (balance >= config.topUpBelow) return { status: 200, body: { granted: 0, balance } };
  if (!allowIp(ip)) return { status: 429, body: { error: "too many grants from this network today" } };

  // Mark first: the guest must be marked before its first action creates
  // its player. An address that already has a player cannot be marked.
  if ((await reader.playerIdOf(address)) === null) {
    try {
      await callPlayers("MarkGuest", [address]);
    } catch (err) {
      console.warn("MarkGuest failed:", err instanceof Error ? err.message : err);
    }
  }
  await transfer(address, config.grant);
  grantsByIp.get(ip)?.push(Date.now()) ?? grantsByIp.set(ip, [Date.now()]);
  return { status: 200, body: { granted: config.grant, balance: balance + config.grant } };
}

const clickStats = new ClickStats(new FileStorage(`${config.dataDir}/stats.json`), reader);
const reportsByIp = new Map<string, number[]>();

/** At most 240 click reports per hour from one network: a player sends one a minute or so. */
function allowReport(ip: string): boolean {
  const hour = Date.now() - 3600_000;
  const recent = (reportsByIp.get(ip) ?? []).filter((t) => t > hour);
  reportsByIp.set(ip, recent);
  if (recent.length >= 240) return false;
  recent.push(Date.now());
  return true;
}

function send(res: ServerResponse, status: number, body: unknown) {
  res.writeHead(status, {
    "content-type": "application/json",
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "content-type",
  });
  res.end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 4096) throw new Error("body too large");
  }
  return raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
}

const server = createServer(async (req, res) => {
  try {
    if (req.method === "OPTIONS") return send(res, 204, {});
    if (req.method === "GET" && req.url === "/health") {
      return send(res, 200, { ok: true, server: serverAddress, bots: pool.size, botsBusy: pool.busy });
    }
    if (req.method === "POST" && req.url === "/bots/fill") {
      const body = await readJson(req);
      const matchId = Number(body.matchId);
      const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
      if (!(matchId > 0)) return send(res, 400, { error: "invalid match id" });
      if (!allowFill(ip)) return send(res, 429, { error: "too many bot requests from this network" });
      try {
        return send(res, 200, { added: await pool.fill(matchId) });
      } catch (err) {
        return send(res, 409, { error: err instanceof Error ? err.message : String(err) });
      }
    }
    if (req.method === "POST" && req.url === "/stats/clicks") {
      const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
      if (!allowReport(ip)) return send(res, 429, { error: "too many reports from this network" });
      const out = await clickStats.record(await readJson(req));
      return send(res, out.status, out.body);
    }
    if (req.method === "GET" && req.url?.startsWith("/stats/clicks?")) {
      const matchId = Number(new URL(req.url, "http://local").searchParams.get("match"));
      if (!(matchId > 0)) return send(res, 400, { error: "invalid match id" });
      return send(res, 200, { matchId, clicks: clickStats.forMatch(matchId) });
    }
    if (req.method === "POST" && req.url === "/faucet") {
      const body = await readJson(req);
      const ip = (req.headers["x-forwarded-for"] as string | undefined)?.split(",")[0]?.trim() || req.socket.remoteAddress || "";
      const out = await faucet(String(body.address ?? ""), ip);
      return send(res, out.status, out.body);
    }
    send(res, 404, { error: "not found" });
  } catch (err) {
    console.error(err);
    send(res, 500, { error: "server error" });
  }
});

await ensureServerRole();
await pool.init();
let ticking = false;
setInterval(async () => {
  if (ticking) return;
  ticking = true;
  await pool.tick().finally(() => (ticking = false));
}, 1500);
setInterval(() => sweep().catch((err) => console.warn("sweep:", err instanceof Error ? err.message : err)), 30_000);
server.listen(config.port, () =>
  console.log(`server ${serverAddress} on :${config.port}, rpc ${config.rpcUrl}, ${pool.size} bots`),
);

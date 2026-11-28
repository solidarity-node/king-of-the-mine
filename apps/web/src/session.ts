import { ChainReader, GameClient, KeySigner, clickReportMessage, loadOrCreateGuestKey, type KeyValueStorage } from "@clickerwars/core";
import { config } from "./config.ts";

/** localStorage, wrapped so that a blocked storage never breaks the app. */
export const browserStorage: KeyValueStorage = {
  get(key) {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  set(key, value) {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* private mode: the key lives only in this tab */
    }
  },
  remove(key) {
    try {
      localStorage.removeItem(key);
    } catch {
      /* ignore */
    }
  },
};

export interface Session {
  client: GameClient;
  signer: KeySigner;
  reader: ChainReader;
  address: string;
}

/** Opens the guest session of this device: its key, signer and client. */
export async function openGuestSession(): Promise<Session> {
  const reader = new ChainReader({ rpcUrl: config.rpcUrl, gamePath: config.gamePath, playersPath: config.playersPath });
  const key = loadOrCreateGuestKey(browserStorage);
  const signer = await KeySigner.create(key, config.rpcUrl, { defaultGasWanted: 30_000_000, feePerGas: config.feePerGas });
  const client = new GameClient(reader, signer, browserStorage);
  return { client, signer, reader, address: await signer.address() };
}

let funding: Promise<number> | null = null;

/** Asks the server's faucet to fund the guest key when it runs low. Calls
 * made while a request is running share it. */
export function fundIfNeeded(session: Session): Promise<number> {
  funding ??= requestFunds(session).finally(() => {
    funding = null;
  });
  return funding;
}

async function requestFunds(session: Session): Promise<number> {
  const balance = await session.signer.balanceUgnot();
  if (balance >= config.topUpBelow) return balance;
  const res = await fetch(`${config.serverUrl}/faucet`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ address: session.address }),
  });
  const body = (await res.json()) as { balance?: number; error?: string };
  if (!res.ok) throw new Error(body.error ?? `faucet answered ${res.status}`);
  return body.balance ?? (await session.signer.balanceUgnot());
}

/** Reports the clicks counted on this device in a match, for the server's
 * statistics, signed with the guest key so that nobody can report for someone
 * else. The count never goes to the chain, which only receives the gems the
 * clicks mined. Best effort: a lost report changes nothing in the game. */
export function reportClicks(session: Session, matchId: number, clicks: number): void {
  if (clicks <= 0) return;
  session.signer
    .signText(clickReportMessage(matchId, session.address, clicks))
    .then(({ pubKey, signature }) =>
      fetch(`${config.serverUrl}/stats/clicks`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ matchId, address: session.address, clicks, pubKey, signature }),
      }),
    )
    .catch(() => undefined);
}

/** Asks the server to seat bots in every free seat of an open lobby. */
export async function fillWithBots(matchId: number): Promise<number> {
  const res = await fetch(`${config.serverUrl}/bots/fill`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ matchId }),
  });
  const body = (await res.json()) as { added?: number; error?: string };
  if (!res.ok) throw new Error(body.error ?? `server answered ${res.status}`);
  return body.added ?? 0;
}

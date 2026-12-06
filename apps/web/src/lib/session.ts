import {
  GameClient,
  GameServer,
  KeyIdentity,
  KeySigner,
  loadOrCreateGuestKey,
  newPrivateKey,
  type KeyValueStorage,
  type MatchReader,
} from "@kingofthemine/core";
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

/** How this device signed in, when it is not as a guest. */
export interface Account {
  kind: "email" | "wallet";
  /** The email, or the wallet's address. */
  label: string;
}

export interface Session {
  client: GameClient;
  server: GameServer;
  reader: MatchReader;
  address: string;
  playerId: number;
  /** null for a guest. */
  account: Account | null;
  /** The private key of this device, which signs the session and, for a signed-in player, their name and avatar. */
  keyHex: string;
}

// The keys of this device: the guest key, created on the first visit, and
// the key of the account it signed in with, which the chain binds to the
// account's player. Signing out drops both: a guest who signed up became
// the account's player, so the device starts over with a new guest.
const accountKeyName = "kingofthemine.accountKey";
const accountName = "kingofthemine.account";
const welcomedName = "kingofthemine.welcomed";
const guestKeyName = "kingofthemine.guestKey"; // loadOrCreateGuestKey's

export function savedAccount(): Account | null {
  const raw = browserStorage.get(accountName);
  return raw && browserStorage.get(accountKeyName) ? (JSON.parse(raw) as Account) : null;
}

/** Whether this device went past the welcome page once. */
export const welcomed = () => browserStorage.get(welcomedName) === "1" || savedAccount() !== null;
export const markWelcomed = () => browserStorage.set(welcomedName, "1");

/** Keeps the key of an account this device signed in with. */
export function saveAccount(keyHex: string, account: Account) {
  browserStorage.set(accountKeyName, keyHex);
  browserStorage.set(accountName, JSON.stringify(account));
  markWelcomed();
}

export function signOut() {
  browserStorage.remove(accountKeyName);
  browserStorage.remove(accountName);
  browserStorage.remove(guestKeyName);
}

/**
 * Opens the session of this device: the key of its account, or else its
 * guest key, proves its address to the game server once, by a signature.
 * Playing costs nothing: no GNOT, no transaction.
 */
export async function openSession(): Promise<Session> {
  const account = savedAccount();
  const key = (account && browserStorage.get(accountKeyName)) || loadOrCreateGuestKey(browserStorage);
  const server = new GameServer(config.serverUrl);
  const { address, playerId } = await server.openSession(await KeyIdentity.create(key));
  return {
    client: new GameClient(server, browserStorage),
    server,
    reader: server,
    address,
    playerId,
    account,
    keyHex: key,
  };
}

/** The key of this device as a signer of transactions: only a signed-in player's name and avatar need one. */
export function signerOf(session: Session): Promise<KeySigner> {
  return KeySigner.create(session.keyHex, config.rpcUrl, { defaultGasWanted: 20_000_000, feePerGas: config.feePerGas }); // a save used 12.6 M at most
}

/**
 * Finishes a sign-in by email, from the link: a new key of this device opens
 * a session and joins the player of the email. The guest session that asked
 * for the link keeps its key, for when the player signs out.
 */
export async function finishEmailSignIn(token: string): Promise<void> {
  const keyHex = newPrivateKey();
  const server = new GameServer(config.serverUrl);
  await server.openSession(await KeyIdentity.create(keyHex));
  const { email } = await server.finishEmailSignIn(token);
  saveAccount(keyHex, { kind: "email", label: email });
}

/** Reports the clicks counted on this device in a match, for the server's
 * statistics. Best effort: a lost report changes nothing in the game. */
export function reportClicks(session: Session, matchId: number, clicks: number): void {
  if (clicks <= 0) return;
  session.server.reportClicks(matchId, clicks).catch(() => undefined);
}

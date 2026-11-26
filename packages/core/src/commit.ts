import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex, utf8ToBytes } from "@noble/hashes/utils.js";

/**
 * The race commitment sent when creating or joining a match: the lowercase
 * hex sha256 of "race|salt|address", the same as RaceCommitment in the realm.
 */
export function raceCommitment(race: number, salt: string, address: string): string {
  return bytesToHex(sha256(utf8ToBytes(`${race}|${salt}|${address}`)));
}

/** A fresh random salt, 32 hex characters. */
export function randomSalt(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

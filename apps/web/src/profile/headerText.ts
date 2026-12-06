// The words of the home page's header: the player's name, how they signed
// in, and what the shop button says to a screen reader.
import type { ChallengesView, PlayerCard, PlayerProfile } from "@kingofthemine/core";
import { shortAddress } from "../lib/names.ts";
import type { Account } from "../lib/session.ts";

/** The name of the session's player: their pseudonym, or what stands for it. */
export function myName(account: Account | null, card: PlayerCard | null): string {
  if (card?.name) return card.name;
  if (!account) return "Guest";
  // A new email account has no player on chain until its first match: its card has number 0.
  return card?.playerId ? `Player #${card.playerId}` : "Player";
}

/** How the player signed in, or that they play as a guest. */
export function signInText(account: Account | null): string {
  if (!account) return "Your progress stays on this device";
  return account.kind === "email" ? "Signed in with email" : "Signed in with Adena";
}

/** The account as shown: the email, or the wallet's address, shortened. */
export function accountLabel(account: Account | null): string {
  if (!account) return "";
  return account.kind === "email" ? account.label : shortAddress(account.label);
}

/** The shop button's label for a screen reader, with the nuggets and diamonds when they are known. */
export function shopLabel(challenges: ChallengesView | null, diamonds: number | null): string {
  const nuggets = challenges ? `, ${challenges.nuggets} nuggets` : "";
  return `Shop${nuggets}${diamonds !== null ? `, ${diamonds} diamonds` : ""}`;
}

/** How far the player is into their level, from 0 to 1. */
export function levelShare(profile: PlayerProfile | null): number {
  return profile ? Math.min(1, profile.levelXp / Math.max(1, profile.nextLevelXp)) : 0;
}

/** Today's challenges done. */
export function challengesDone(challenges: ChallengesView | null): number {
  return challenges ? challenges.daily.filter((challenge) => challenge.n >= challenge.of).length : 0;
}

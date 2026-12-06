// Support tickets: a player picks what a
// ticket is about, writes a message, and the game server keeps it and sends
// it to the team by email. Nothing of it goes on chain.

import type { PlayerMatch } from "./match.ts";

/** What a ticket is about, in the order the support page lists them. */
export const supportTopics = ["bug", "account", "purchase", "match", "idea", "other"] as const;
export type SupportTopic = (typeof supportTopics)[number];

/** The name of each topic, on the support page and in the team's email. */
export const supportTopicNames: Record<SupportTopic, string> = {
  bug: "Bug",
  account: "Account",
  purchase: "Purchases",
  match: "Match",
  idea: "Idea",
  other: "Other",
};

/** The longest message a ticket may carry, and the shortest. */
export const ticketMessageMax = 2000;
export const ticketMessageMin = 10;

/** A ticket the player sent, as their support page lists it. */
export interface TicketSummary {
  /** The ticket's number, the one the team's email names. */
  n: number;
  topic: SupportTopic;
  /** When it was sent, in seconds. */
  at: number;
  /** The start of the message. */
  excerpt: string;
}

/** A demo payment of the player, to name in a ticket about a purchase. */
export interface SupportPurchase {
  /** The server's id of the payment. */
  id: string;
  /** What was bought, in words: "Pouch · 400 diamonds". */
  name: string;
  at: number;
}

/** What the support page needs: where the team answers, what a ticket may point at, and the tickets sent. */
export interface SupportView {
  /** The email of the player's account, masked ("m***@gmail.com"); null for a guest or a wallet, who may give one. */
  replyTo: string | null;
  /** The player's latest demo payments, newest first. */
  purchases: SupportPurchase[];
  /** The player's latest matches, newest first. */
  matches: PlayerMatch[];
  /** The player's latest tickets, newest first. */
  tickets: TicketSummary[];
}

/** A ticket to send. `matchId` and `payment` point at what it is about; `email` is where to answer a player with no email account. */
export interface NewTicket {
  topic: SupportTopic;
  message: string;
  email?: string;
  matchId?: number;
  payment?: string;
}

/** The answer to a ticket sent: its number, and the support page again. */
export interface TicketSent {
  n: number;
  view: SupportView;
}

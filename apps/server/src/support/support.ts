// Support tickets. A player picks what a
// ticket is about and writes a message; the server numbers it, keeps it
// under the player's home, and sends it to the team's address by email, with
// what helps to find the player: their key, their number on chain, the match
// or the payment it names. The team answers by email: to the player's
// account, or to the email a guest or a wallet gave. Private to the server:
// nothing of it goes on chain.

import {
  type KeyValueStorage,
  type PlayerMatch,
  type SupportTopic,
  type SupportView,
  type TicketSent,
  type TicketSummary,
  supportTopicNames,
  supportTopics,
  ticketMessageMax,
  ticketMessageMin,
} from "@kingofthemine/core";
import { maskEmail, normalizeEmail } from "../accounts/accounts.ts";
import { Invalid } from "../errors.ts";
import type { Email } from "../mail.ts";
import { arrayOf, isNumber, isString, nullable, objectOf, oneOf, parseJson } from "../shape.ts";
import { diamondPacks, shopItems } from "../shop/items.ts";

/** A ticket as the server keeps it. */
export interface Ticket {
  n: number;
  /** When it was sent, in seconds. */
  at: number;
  topic: SupportTopic;
  message: string;
  /** The key that sent it, and its player on chain; null when the chain did not know them. */
  address: string;
  playerId: number | null;
  /** Where the team answers; null when the player gave no email. */
  email: string | null;
  /** The match and the demo payment the ticket names, if any. */
  matchId: number | null;
  payment: string | null;
}

const isTicket = objectOf({
  n: isNumber,
  at: isNumber,
  topic: oneOf(supportTopics),
  message: isString,
  address: isString,
  playerId: nullable(isNumber),
  email: nullable(isString),
  matchId: nullable(isNumber),
  payment: nullable(isString),
});
const isTickets = arrayOf(isTicket);

/** Who sends a ticket, as the server knows them when it arrives. */
export interface Sender {
  address: string;
  /** Where the player's progress is kept (homes.ts): their tickets too, the same on all their keys. */
  home: string;
  playerId: number | null;
  /** The email of their account; null for a guest or a wallet. */
  accountEmail: string | null;
  /** Their latest matches and demo payments, newest first. */
  matches: PlayerMatch[];
  purchases: Array<{ id: string; pack: string; at: number }>;
}

export interface SupportDeps {
  store: KeyValueStorage;
  clock: () => number;
  /** Sends a ticket's email to the team. A failure is logged: the ticket stays kept. */
  send: (email: Omit<Email, "to">) => Promise<void>;
}

/** The tickets kept in a player's list; the table keeps them all (db/kv.ts). */
export const ticketsKept = 20;
/** The tickets, matches and purchases the support page shows. */
const shown = 10;
/** The start of a message, in the list of tickets. */
const excerptLength = 80;
/** Where the number of the last ticket is kept. */
const lastTicketKey = "support/last";

/** The text without control characters, but for tabs and new lines. */
const withoutControls = (text: string) =>
  [...text]
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code === 9 || code === 10 || (code >= 32 && code !== 127);
    })
    .join("");

/** What a purchase was, in words: "Pouch · 400 diamonds", or the item's name for an older payment. */
export function purchaseName(pack: string): string {
  const diamonds = diamondPacks.find((candidate) => candidate.id === pack);
  if (diamonds) return `${diamonds.name} · ${diamonds.diamonds.toLocaleString("en-US")} diamonds`;
  return shopItems.find((item) => item.id === pack)?.name ?? pack;
}

const dateOf = (at: number) => `${new Date(at * 1000).toISOString().slice(0, 16).replace("T", " ")} UTC`;

export class Support {
  constructor(private readonly deps: SupportDeps) {}

  /** The support page of a player: where the team answers, what a ticket may name, and the tickets sent. */
  view(sender: Sender): SupportView {
    return {
      replyTo: sender.accountEmail ? maskEmail(sender.accountEmail) : null,
      purchases: sender.purchases
        .slice(0, shown)
        .map((purchase) => ({ id: purchase.id, name: purchaseName(purchase.pack), at: purchase.at })),
      matches: sender.matches.slice(0, shown),
      tickets: this.tickets(sender.home).slice(-shown).reverse().map(summary),
    };
  }

  /** Checks a ticket, keeps it with the next number, and sends it to the team. */
  submit(sender: Sender, body: Record<string, unknown>): TicketSent {
    const ticket = this.read(sender, body);
    const n = Number(this.deps.store.get(lastTicketKey) ?? 0) + 1;
    const kept: Ticket = { n, ...ticket };
    this.deps.store.set(lastTicketKey, String(n));
    const list = [...this.tickets(sender.home), kept].slice(-ticketsKept);
    this.deps.store.set(`support/${sender.home}`, JSON.stringify(list));
    this.deps
      .send(ticketEmail(kept, sender))
      .catch((err: unknown) => console.error(`support: ticket #${n} is kept, but its email failed:`, err));
    return { n, view: this.view(sender) };
  }

  /** A player's tickets, oldest first. */
  tickets(home: string): Ticket[] {
    const raw = this.deps.store.get(`support/${home}`);
    return raw ? parseJson(raw, isTickets, "support") : [];
  }

  /** The ticket in a request, checked; what it names must be the player's own. */
  private read(sender: Sender, body: Record<string, unknown>): Omit<Ticket, "n"> {
    const topic = body.topic;
    if (!oneOf(supportTopics)(topic)) throw new Invalid("pick what the ticket is about");
    const message = withoutControls(String(body.message ?? "")).trim();
    if (message.length < ticketMessageMin) throw new Invalid(`write at least ${ticketMessageMin} characters`);
    if (message.length > ticketMessageMax) throw new Invalid(`a ticket holds ${ticketMessageMax} characters at most`);

    let email = sender.accountEmail;
    if (!email && body.email !== undefined && body.email !== "") {
      email = normalizeEmail(body.email);
      if (!email) throw new Invalid("this is not an email address");
    }

    let matchId: number | null = null;
    if (body.matchId !== undefined && body.matchId !== null) {
      if (!sender.matches.some((match) => match.id === body.matchId)) {
        throw new Invalid("this is not one of your matches");
      }
      matchId = body.matchId as number;
    }
    let payment: string | null = null;
    if (body.payment !== undefined && body.payment !== null && body.payment !== "") {
      if (!sender.purchases.some((purchase) => purchase.id === body.payment)) {
        throw new Invalid("this is not one of your purchases");
      }
      payment = body.payment as string;
    }

    return {
      at: this.deps.clock(),
      topic,
      message,
      address: sender.address,
      playerId: sender.playerId,
      email,
      matchId,
      payment,
    };
  }
}

function summary(ticket: Ticket): TicketSummary {
  const excerpt =
    ticket.message.length > excerptLength ? `${ticket.message.slice(0, excerptLength - 1).trimEnd()}…` : ticket.message;
  return { n: ticket.n, topic: ticket.topic, at: ticket.at, excerpt };
}

/** The email the team gets for a ticket: plain text, answered to the player when they have an email. */
export function ticketEmail(ticket: Ticket, sender: Sender): Omit<Email, "to"> {
  const name = supportTopicNames[ticket.topic];
  const named = sender.matches.find((match) => match.id === ticket.matchId);
  const payment = sender.purchases.find((purchase) => purchase.id === ticket.payment);
  const lines = [
    `Ticket #${ticket.n} · ${name}`,
    `Sent: ${dateOf(ticket.at)}`,
    "",
    `Player: ${ticket.playerId === null ? "not on chain yet" : `#${ticket.playerId} on chain`}`,
    `Key: ${ticket.address}`,
    `Home: ${sender.home}`,
    `Answer to: ${
      ticket.email === null
        ? "nobody: no email given"
        : `${ticket.email} (${sender.accountEmail ? "their account" : "the email they gave"})`
    }`,
  ];
  if (named) lines.push(`Match: #${named.id} (${named.status})`);
  if (payment) lines.push(`Payment: ${payment.id} · ${purchaseName(payment.pack)} · ${dateOf(payment.at)}`);
  if (sender.matches.length > 0) {
    lines.push(
      `Latest matches: ${sender.matches
        .slice(0, 5)
        .map((match) => `#${match.id}`)
        .join(", ")}`,
    );
  }
  lines.push("", "Message:", ticket.message);
  if (ticket.email) lines.push("", "Reply to this email to answer the player.");
  return {
    subject: `[King of the Mine] Ticket #${ticket.n} · ${name}`,
    text: lines.join("\n"),
    ...(ticket.email ? { replyTo: ticket.email } : {}),
  };
}

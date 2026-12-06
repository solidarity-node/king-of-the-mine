// The words of the support page: what each topic
// covers and asks, and how a match, a purchase or a day reads.

import type { PlayerMatch, SupportPurchase, SupportTopic } from "@kingofthemine/core";
import { statusText } from "../home/homeText.ts";
import { formatName, lengthName } from "../lib/names.ts";

export const topicIcons: Record<SupportTopic, string> = {
  bug: "🐞",
  account: "🔑",
  purchase: "💎",
  match: "⚔️",
  idea: "💡",
  other: "✉️",
};

/** What a topic covers, under its name in the list. */
export const topicNotes: Record<SupportTopic, string> = {
  bug: "Something broke",
  account: "Sign-in, email, wallet, progress",
  purchase: "Diamonds, skins, No ads",
  match: "A result, a rating, a player",
  idea: "Make the game better",
  other: "Anything else",
};

/** The label of the message, and what to write in it. */
export const topicAsks: Record<SupportTopic, { label: string; hint: string }> = {
  bug: { label: "What happened?", hint: "What did you do, what happened, and what did you expect?" },
  account: { label: "What went wrong?", hint: "Which email or wallet? What did you see?" },
  purchase: { label: "What went wrong?", hint: "What is missing, or what did you get by mistake?" },
  match: { label: "What went wrong?", hint: "Tell us what happened. To report a player, say who." },
  idea: { label: "Your idea", hint: "What would you change, and why?" },
  other: { label: "Your message", hint: "Tell us." },
};

const dayFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
const timeFormat = new Intl.DateTimeFormat("en-US", { hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** A day as the lists show it: "Today", "Yesterday" or "Dec 3", from seconds. */
export function dayText(at: number, now: number): string {
  const day = new Date(at * 1000).toDateString();
  if (day === new Date(now * 1000).toDateString()) return "Today";
  if (day === new Date((now - 86_400) * 1000).toDateString()) return "Yesterday";
  return dayFormat.format(at * 1000);
}

/** A match in the list a ticket may name: "#318 · 1v1 · 3 min · finished". */
export function matchLabel(match: PlayerMatch, lengthSeconds: readonly number[] | undefined): string {
  return `#${match.id} · ${formatName(match.format)} · ${lengthName(match.length, lengthSeconds)} · ${statusText[match.status]}`;
}

/** A purchase in the list a ticket may name: "Pouch · 400 diamonds · Dec 6, 18:42". */
export function purchaseLabel(purchase: SupportPurchase): string {
  return `${purchase.name} · ${dayFormat.format(purchase.at * 1000)}, ${timeFormat.format(purchase.at * 1000)}`;
}

// The match's log in sentences, for the match menu.
import type { LogEntry, MatchView } from "@kingofthemine/core";
import { gems, perSecond, playerName } from "../lib/names.ts";

/** How the log names the players: "You", "you", "Your", "your", or the player's name. */
interface Names {
  subject: (seat: number) => string;
  object: (seat: number) => string;
  owner: (seat: number, start?: boolean) => string;
  isMe: (seat: number) => boolean;
}

function namesFor(view: MatchView, myId: number | null): Names {
  const isMe = (seat: number) => view.players?.[seat]?.playerId === myId;
  const name = (seat: number) => {
    const player = view.players?.[seat];
    return player ? playerName(player) : "?";
  };
  return {
    isMe,
    subject: (seat) => (isMe(seat) ? "You" : name(seat)),
    object: (seat) => (isMe(seat) ? "you" : name(seat)),
    owner: (seat, start = false) => {
      if (!isMe(seat)) return `${name(seat)}'s`;
      return start ? "Your" : "your";
    },
  };
}

/** An entry of the log in a sentence; `bounced` when a Sentinel sent the attack back. */
function describe(entry: LogEntry, bounced: boolean, { subject, object, owner, isMe }: Names): string {
  const { from, to, amount } = entry;
  switch (entry.what) {
    case "rats":
      if (bounced)
        return `The rats bounced back: they eat ${perSecond(amount)} of ${owner(to)} mining, for ${object(from)}.`;
      return `${owner(from, true)} rats are eating ${owner(to)} mining: ${perSecond(amount)} for a while.`;
    case "raid":
      if (bounced)
        return `The raid bounced back: thieves grabbed ${gems(amount)} of ${owner(to)} gems, for ${object(from)}.`;
      return `${owner(from, true)} thieves grabbed ${gems(amount)} of ${owner(to)} gems and ran for the bridge.`;
    case "raid_escaped":
      return `${owner(from, true)} thieves got away with ${gems(amount)} of ${owner(to)} gems.`;
    case "raid_blocked":
      return `${subject(to)} ${isMe(to) ? "were" : "was"} safe from ${owner(from)} raid.`;
    case "cave_in":
      if (bounced) return `The cave-in bounced back: ${owner(to)} mine lost ${perSecond(amount)} for a while.`;
      return `${owner(from, true)} cave-in shut part of ${owner(to)} mine: −${perSecond(amount)} for a while.`;
    case "trap":
      if (bounced) return `The trap bounced back: it cuts ${perSecond(amount)} of ${owner(to)} mining, for a while.`;
      return `${owner(from, true)} trap landed in ${owner(to)} mine: −${perSecond(amount)} while it stays.`;
    case "quake":
      if (bounced)
        return `The quake bounced back: tremors cut ${perSecond(amount)} of ${owner(to)} mining, for a while.`;
      return `${owner(from, true)} quake shook ${owner(to)} mine: −${perSecond(amount)} until the tremors are chased.`;
    case "decoy":
      return `${owner(from, true)} convoy to ${object(to)} was a fake: it carried nothing.`;
    case "intercept_decoy":
      return `${subject(from)} intercepted a fake convoy: there was nothing to steal.`;
    case "shielded":
      return `${owner(from, true)} attack bounced off ${owner(to)} Crystal Shield.`;
    case "cave_in_empty":
      return `${owner(from, true)} cave-in found no mine: ${gems(amount)} gems came back.`;
    case "send":
      return `${subject(from)} sent ${object(to)} ${gems(amount)} gems.`;
    case "convoy":
      return `${owner(from, true)} convoy brought ${object(to)} ${gems(amount)} gems.`;
    case "intercept":
      return `${subject(from)} intercepted a convoy to ${object(to)} and stole ${gems(amount)} gems.`;
    case "intercept_missed":
      return `${owner(from, true)} interception found no convoy.`;
    case "troll_up":
      return `A troll came out in the tunnel, with a chest of ${gems(amount)} gems.`;
    case "troll_down":
      return `${subject(from)} knocked the troll out: its chest of ${gems(amount)} gems was shared by the hits.`;
    case "troll_pillage":
      return `The troll left, robbing ${object(to)} of ${gems(amount)} gems.`;
    case "returned":
      return `${owner(to, true)} Sentinel sent ${owner(from)} attack back.`;
    case "hunt":
      return `${owner(from, true)} ferrets chased ${amount} intruders.`;
    case "surrender":
      return `${subject(from)} surrendered.`;
  }
}

/** A line of the log as a key, to tell the lines a read adds to those of the read before: the log has no ids. */
export const logKey = (entry: LogEntry) => `${entry.at}/${entry.what}/${entry.from}/${entry.to}/${entry.amount}`;

/** A line of the log told to a player, with a key that stays the same from one read to the next. */
export interface LogItem {
  key: string;
  text: string;
}

/**
 * The latest entries of the match's log, newest first, in sentences told to
 * player `myId`. Two entries can say the same thing at the same second: each
 * key adds how many alike came before it.
 */
export function logItems(view: MatchView, myId: number | null, count = 6): LogItem[] {
  const log = view.log ?? [];
  const names = namesFor(view, myId);
  const seen = new Map<string, number>();
  return log
    .map((entry, index) => {
      const said = logKey(entry);
      const alike = seen.get(said) ?? 0;
      seen.set(said, alike + 1);
      // An attack sent back by a Sentinel follows its "returned" entry.
      const before = log[index - 1];
      const text = describe(entry, before?.what === "returned" && before.at === entry.at, names);
      return { key: `${said}#${alike}`, text };
    })
    .reverse()
    .slice(0, count);
}

/** The latest entries of the match's log, newest first, in sentences told to player `myId`. */
export const logLines = (view: MatchView, myId: number | null, count = 6): string[] =>
  logItems(view, myId, count).map((item) => item.text);

// The words of the match screen: who leads, the title, the time left, the countdown and the end.
import type { MatchInvite, MatchView } from "@kingofthemine/core";
import { count, formatName, lengthName, seconds, wholeGems } from "../lib/names.ts";

/** The gap between the whole gems the two sides' scores show: positive when ours is bigger. */
const shownGap = (ours: number, theirs: number) => wholeGems(ours) - wholeGems(theirs);

/**
 * Who leads and by how much, over the arena: "Tied", "You lead +12", "Your
 * team leads +12", "They lead +3" or "<rival> leads +3". `ours` and `theirs`
 * are the stocks of the two sides, in milli-gems; `duo` for a 2v2. The lead
 * is the gap between the whole gems the scores show: "Tied" when they show
 * the same number, never "+0".
 */
export function leadText(ours: number, theirs: number, duo: boolean, rival: string): string {
  const gap = shownGap(ours, theirs);
  if (gap === 0) return "Tied";
  if (gap > 0) return `${duo ? "Your team leads" : "You lead"} +${count(gap)}`;
  return `${duo ? "They lead" : `${rival} leads`} +${count(-gap)}`;
}

/** Who leads, for a spectator, by the names of the two sides: "Tied", "Ann leads +12", "Team 2 leads +3". */
export function watchedLeadText(ours: number, theirs: number, ourName: string, theirName: string): string {
  const gap = shownGap(ours, theirs);
  if (gap === 0) return "Tied";
  return gap > 0 ? `${ourName} leads +${count(gap)}` : `${theirName} leads +${count(-gap)}`;
}

/** Whether a match counts for the ratings: the chain's answer once it has the result, before that a match of ranked players found by the queue. */
export const rankedMatch = (view: MatchView) => (view.recorded ? view.ranked : !!view.onChain);

/** The match's title: its story level, or its number, format and length (`lengthSeconds`: HelpFacts.seconds). */
export function matchTitle(view: MatchView, lengthSeconds: readonly number[] | undefined): string {
  if (view.campaign) return `Story · level ${view.campaign.level}`;
  return `Match #${view.id} · ${formatName(view.format)} · ${lengthName(view.length, lengthSeconds)}`;
}

/** The time on the arena's clock: until the end, until the start, or none left. */
export function timeLeft(view: MatchView, serverTime: number): string {
  if (view.status === "running") return seconds(view.endAt - serverTime);
  if (view.status === "starting") return seconds(view.startAt - serverTime);
  return "0 s";
}

/**
 * The seconds left before the start while the countdown shows, or null: from
 * the moment the start is known, then below zero for the second of "Go!".
 */
export function countdownAt(view: MatchView, serverTime: number): number | null {
  const startsIn = view.startAt - serverTime;
  return view.status === "starting" || (view.status === "running" && startsIn > -1) ? startsIn : null;
}

/** What is stamped at the end, while the last gems are counted: a surrender ends the match early. */
export const endText = (view: MatchView) => (view.surrenderTeam >= 0 ? "Game over!" : "Time's up!");

/** Whether the clock shows red: the last 30 seconds of the match. */
export const hurry = (view: MatchView, serverTime: number) => view.status === "running" && view.endAt - serverTime < 30;

/** The words of the clock over a match that is not on the arena: the lobby, the countdown, the end. */
export function clockText(view: MatchView, serverTime: number): string {
  switch (view.status) {
    case "lobby":
      return `Lobby closes in ${seconds(view.lobbyDeadline - serverTime)}`;
    case "starting":
      return `Starts in ${seconds(view.startAt - serverTime)}`;
    case "running":
      return `⏱ ${seconds(view.endAt - serverTime)}`;
    case "ended":
      return endText(view);
    case "settled":
      return "Finished";
    default:
      return "";
  }
}

/** Where a match only for friends stands: it waits for them; once they came or said no, bots fill the rest. */
export function inviteText(invite: MatchInvite): string {
  const said = (no: boolean) =>
    invite.names.filter((_, i) => invite.declined.includes(invite.to[i] ?? -1) === no).join(" and ");
  if (invite.pending > 0)
    return `Waiting for ${said(false)}: they see your invite on their home page. Nobody else can take the seat.`;
  if (invite.declined.length > 0) return `${said(true)} said not now. Fill the seats with bots, or leave.`;
  return "Your friend is here: fill the other team with bots to start.";
}

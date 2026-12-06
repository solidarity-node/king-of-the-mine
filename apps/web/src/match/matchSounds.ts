// The sounds of a match (sound.ts), from what changed between two reads of
// its view: the last seconds of the countdown, the start and the end, the
// attacks that leave or come, what lands in the player's mine, the troll,
// and the player's own buildings and heroes. The taps sound where they
// happen (MatchScreen, ArenaView).

import { useEffect, useRef } from "react";
import type { LogEntry, MatchView } from "@kingofthemine/core";
import { play, type Sound } from "../lib/sound.ts";
import { logKey } from "./logLines.ts";

/** What lands in the player's mine, by the line of the match's log. */
const landing: Partial<Record<LogEntry["what"], Sound>> = {
  rats: "rats",
  raid: "raid",
  trap: "trap",
  cave_in: "caveIn",
};

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The sound of a settled match: won, drawn (no winner), or lost. */
function endSound(winner: number, myTeam: number): Sound {
  if (winner === myTeam) return "win";
  return winner < 0 ? "end" : "lose";
}

/** The seconds of the countdown that tick: the last three, once each. */
export const ticks = (left: number | null, ticked: number | null) =>
  left !== null && left !== ticked && left >= 1 && left <= 3;

/**
 * The sounds of what changed from the read `before` to the read `after` of
 * the same match, in the order they play. Without a seat (a spectator), only
 * the start and the end; without a team, no win or loss.
 */
export function soundsBetween(
  before: MatchView,
  after: MatchView,
  mySeat: number | null,
  myTeam: number | null,
): Sound[] {
  if (before.id !== after.id) return [];
  const sounds: Sound[] = [];
  if (before.status === "starting" && after.status === "running") sounds.push("go");
  if (before.status === "running" && after.status === "ended") sounds.push("end");
  if (before.status !== "settled" && after.status === "settled" && myTeam !== null && after.winner !== undefined) {
    sounds.push(endSound(after.winner, myTeam));
  }
  if (mySeat === null) return sounds;

  const flying = new Set((before.incoming ?? []).map((attack) => attack.id));
  for (const attack of after.incoming ?? []) {
    if (flying.has(attack.id)) continue;
    if (attack.from === mySeat) sounds.push("launch");
    else if (attack.to === mySeat) sounds.push("incoming");
  }

  const logged = new Set((before.log ?? []).map(logKey));
  for (const entry of after.log ?? []) {
    if (logged.has(logKey(entry))) continue;
    if (entry.what === "troll_up") sounds.push("trollUp");
    else if (entry.what === "troll_down") sounds.push("trollDown");
    else if (
      (entry.what === "raid_blocked" || entry.what === "intercept") &&
      (entry.from === mySeat || entry.to === mySeat)
    )
      sounds.push("blocked");
    else if (entry.to === mySeat) {
      const sound = landing[entry.what];
      if (sound) sounds.push(sound);
    }
  }

  const was = before.players?.find((seat) => seat.seat === mySeat);
  const now = after.players?.find((seat) => seat.seat === mySeat);
  if (was && now) {
    if (sum(now.buildings) > sum(was.buildings)) sounds.push("build");
    if (sum(now.heroes.map((hero) => hero.level)) > sum(was.heroes.map((hero) => hero.level))) sounds.push("hero");
  }
  return sounds;
}

export function useMatchSounds(
  view: MatchView | null,
  mySeat: number | null,
  myTeam: number | null,
  serverTime: number,
) {
  // The last three seconds of the countdown, one tick each.
  const left = view?.status === "starting" ? Math.ceil(view.startAt - serverTime) : null;
  const ticked = useRef<number | null>(null);
  useEffect(() => {
    if (ticks(left, ticked.current)) play("tick");
    ticked.current = left;
  }, [left]);

  const lastRead = useRef<MatchView | null>(null);
  useEffect(() => {
    const before = lastRead.current;
    lastRead.current = view;
    if (view && before) for (const sound of soundsBetween(before, view, mySeat, myTeam)) play(sound);
  }, [view, mySeat, myTeam]);
}

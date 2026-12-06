// The sounds of a match (sound.ts), from what changed between two reads of
// its view: the last seconds of the countdown, the start and the end, the
// attacks that leave or come, what lands in the player's mine, the troll,
// and the player's own buildings and heroes. The taps sound where they
// happen (MatchScreen, ArenaView).

import { useEffect, useRef } from "react";
import type { LogEntry, MatchView } from "@kingofthemine/core";
import { play, type Sound } from "../lib/sound.ts";

/** What lands in the player's mine, by the line of the match's log. */
const landing: Partial<Record<LogEntry["what"], Sound>> = {
  rats: "rats",
  raid: "raid",
  trap: "trap",
  cave_in: "caveIn",
};

/** A line of the log, as a key to find it in the previous read. */
const key = (entry: LogEntry) => `${entry.at}/${entry.what}/${entry.from}/${entry.to}/${entry.amount}`;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

/** The sound of a settled match: won, drawn (no winner), or lost. */
function endSound(winner: number, myTeam: number): Sound {
  if (winner === myTeam) return "win";
  return winner < 0 ? "end" : "lose";
}

export function useMatchSounds(view: MatchView | null, mySeat: number | null, myTeam: number | null, t: number) {
  // The last three seconds of the countdown, one tick each.
  const left = view?.status === "starting" ? Math.ceil(view.startAt - t) : null;
  const counted = useRef<number | null>(null);
  useEffect(() => {
    if (left !== null && left !== counted.current && left >= 1 && left <= 3) play("tick");
    counted.current = left;
  }, [left]);

  const before = useRef<MatchView | null>(null);
  useEffect(() => {
    const prev = before.current;
    before.current = view;
    if (!view || !prev || prev.id !== view.id) return;

    if (prev.status === "starting" && view.status === "running") play("go");
    if (prev.status === "running" && view.status === "ended") play("end");
    if (prev.status !== "settled" && view.status === "settled" && myTeam !== null && view.winner !== undefined) {
      play(endSound(view.winner, myTeam));
    }
    if (mySeat === null) return;

    const flying = new Set((prev.incoming ?? []).map((attack) => attack.id));
    for (const attack of view.incoming ?? []) {
      if (flying.has(attack.id)) continue;
      if (attack.from === mySeat) play("launch");
      else if (attack.to === mySeat) play("incoming");
    }

    const logged = new Set((prev.log ?? []).map(key));
    for (const entry of view.log ?? []) {
      if (logged.has(key(entry))) continue;
      if (entry.what === "troll_up") play("trollUp");
      else if (entry.what === "troll_down") play("trollDown");
      else if (
        (entry.what === "raid_blocked" || entry.what === "intercept") &&
        (entry.from === mySeat || entry.to === mySeat)
      )
        play("blocked");
      else if (entry.to === mySeat) {
        const sound = landing[entry.what];
        if (sound) play(sound);
      }
    }

    const was = prev.players?.find((seat) => seat.seat === mySeat);
    const now = view.players?.find((seat) => seat.seat === mySeat);
    if (was && now) {
      if (sum(now.buildings) > sum(was.buildings)) play("build");
      if (sum(now.heroes.map((hero) => hero.level)) > sum(was.heroes.map((hero) => hero.level))) play("hero");
    }
  }, [view, mySeat, myTeam]);
}

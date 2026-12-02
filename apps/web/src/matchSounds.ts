// The sounds of a match (sound.ts), from what changed between two reads of
// its view: the last seconds of the countdown, the start and the end, the
// attacks that leave or come, what lands in the player's mine, the troll,
// and the player's own buildings and heroes. The taps sound where they
// happen (MatchScreen, ArenaView).

import { useEffect, useRef } from "react";
import type { LogEntry, MatchView } from "@clickerwars/core";
import { play, type Sound } from "./sound.ts";

/** What lands in the player's mine, by the line of the match's log. */
const landing: Partial<Record<LogEntry["what"], Sound>> = {
  rats: "rats",
  raid: "raid",
  trap: "trap",
  cave_in: "caveIn",
};

const key = (e: LogEntry) => `${e.at}/${e.what}/${e.from}/${e.to}/${e.amount}`;
const sum = (n: number[]) => n.reduce((a, b) => a + b, 0);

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
      play(view.winner === myTeam ? "win" : view.winner < 0 ? "end" : "lose");
    }
    if (mySeat === null) return;

    const flying = new Set((prev.incoming ?? []).map((a) => a.id));
    for (const a of view.incoming ?? []) {
      if (flying.has(a.id)) continue;
      if (a.from === mySeat) play("launch");
      else if (a.to === mySeat) play("incoming");
    }

    const logged = new Set((prev.log ?? []).map(key));
    for (const e of view.log ?? []) {
      if (logged.has(key(e))) continue;
      if (e.what === "troll_up") play("trollUp");
      else if (e.what === "troll_down") play("trollDown");
      else if ((e.what === "raid_blocked" || e.what === "intercept") && (e.from === mySeat || e.to === mySeat)) play("blocked");
      else if (e.to === mySeat) {
        const s = landing[e.what];
        if (s) play(s);
      }
    }

    const was = prev.players?.find((p) => p.seat === mySeat);
    const now = view.players?.find((p) => p.seat === mySeat);
    if (was && now) {
      if (sum(now.buildings) > sum(was.buildings)) play("build");
      if (sum(now.heroes.map((h) => h.level)) > sum(was.heroes.map((h) => h.level))) play("hero");
    }
  }, [view, mySeat, myTeam]);
}

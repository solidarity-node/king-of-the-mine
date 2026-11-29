import { useState } from "react";
import { Building, type MatchView, type SeatView } from "@clickerwars/core";
import { browserStorage } from "./session.ts";

// The guided first matches: a short tip at the
// right moment, each shown once on this device. It reads the match as the
// server sent it, and only says where to look; it knows no rule.

interface Tip {
  id: string;
  text: string;
}

const seenName = "clickerwars.tips";

function seen(): string[] {
  try {
    return JSON.parse(browserStorage.get(seenName) ?? "[]") as string[];
  } catch {
    return [];
  }
}

/** The tip the match calls for now, among those not seen yet. */
function tipFor(view: MatchView, me: SeatView, t: number, done: string[]): Tip | null {
  const tips: Array<Tip & { when: boolean }> = [
    { id: "tap", when: view.status === "running" && t - view.startAt < 25, text: "Tap the big crystal to mine gems. The gems you hold at the end are your score." },
    {
      id: "build",
      when: view.status === "running" && (me.buildings[Building.Prospector] ?? 0) === 0 && me.stock >= (me.nextCost[Building.Prospector] ?? Infinity),
      text: "You can afford a Prospector: open Build. It mines for you every second, until the end.",
    },
    {
      id: "defend",
      when: (view.incoming ?? []).some((a) => a.to === me.seat && a.arriveAt > t && a.kind !== 4),
      text: "An attack is coming! The red bar says what it is and how to stop it, with its button.",
    },
    { id: "troll", when: (view.trolls ?? []).some((x) => !x.over && x.hp > 0 && x.at <= t && t < x.until), text: "A troll blocks the tunnel: tap it! Its chest goes to those who hit it." },
    { id: "attack", when: view.status === "running" && t - view.startAt > 70, text: "Rich enough? Open Attack: rats eat their mining, a raid steals their gems." },
  ];
  return tips.find((x) => x.when && !done.includes(x.id)) ?? null;
}

export function Coach({ view, me, t }: { view: MatchView; me: SeatView; t: number }) {
  const [done, setDone] = useState(seen);
  const tip = tipFor(view, me, t, done);
  if (!tip) return null;
  const dismiss = () => {
    const next = [...done, tip.id];
    setDone(next);
    browserStorage.set(seenName, JSON.stringify(next));
  };
  return (
    <div className="coach" role="status">
      <span>{tip.text}</span>
      <button onClick={dismiss}>Got it</button>
    </div>
  );
}

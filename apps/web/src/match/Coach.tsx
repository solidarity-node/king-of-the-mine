import { useState } from "react";
import type { MatchView, SeatView } from "@kingofthemine/core";
import { browserStorage } from "../lib/session.ts";
import { tipFor, type GuideStep } from "./coachText.ts";

// The guided first matches: a short tip at the
// right moment, each shown once on this device (what it says: coachText.ts),
// and the guide of a story level.

const seenName = "kingofthemine.tips";

function seen(): string[] {
  try {
    return JSON.parse(browserStorage.get(seenName) ?? "[]") as string[];
  } catch {
    return [];
  }
}

export function Coach({ view, me, serverTime }: { view: MatchView; me: SeatView; serverTime: number }) {
  const [done, setDone] = useState(seen);
  const tip = tipFor(view, me, serverTime, done);
  if (!tip) return null;
  const dismiss = () => {
    const next = [...done, tip.id];
    setDone(next);
    browserStorage.set(seenName, JSON.stringify(next));
  };
  return (
    <div className="coach" role="status">
      <span>{tip.text}</span>
      <button type="button" onClick={dismiss}>
        Got it
      </button>
    </div>
  );
}

/** The story guide, above the scores; it replaces the tips in a story level. */
export function StoryGuide({ step }: { step: GuideStep | null }) {
  if (!step) return null;
  return (
    <div className="coach guide" role="status">
      <span>{step.text}</span>
    </div>
  );
}

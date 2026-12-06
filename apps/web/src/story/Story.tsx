// The story mode: "the descent", a path that winds
// down into the mine, one cave layer per chapter. Tap a level for its sheet,
// then Play: the server starts the level against its bot.
import { useEffect, useState } from "react";
import { messageOf, type CampaignView, type LevelDef, type Race } from "@kingofthemine/core";
import { CaveScene } from "../ui/CaveScene.tsx";
import { Nugget } from "../ui/Rewards.tsx";
import type { Session } from "../lib/session.ts";
import { Descent } from "./Descent.tsx";
import { levelState } from "./goals.ts";
import { LevelSheet } from "./LevelSheet.tsx";
import { Stars } from "./Stars.tsx";

export function StoryScreen({
  session,
  race,
  nuggets,
  onBack,
  onOpen,
}: {
  session: Session;
  race: Race;
  nuggets: number | null;
  onBack: () => void;
  onOpen: (id: number) => void;
}) {
  const [view, setView] = useState<CampaignView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<LevelDef | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    session.server
      .campaign()
      .then(setView)
      .catch((failure) => setError(messageOf(failure)));
  }, [session]);

  const total = view ? view.best.reduce((sum, stars) => sum + stars, 0) : 0;

  const play = async (level: LevelDef) => {
    setBusy(true);
    setError(null);
    try {
      onOpen(await session.server.playLevel(level.n, race));
    } catch (failure) {
      setError(messageOf(failure));
      setBusy(false);
    }
  };

  return (
    <div className="story">
      <CaveScene />
      <header className="story-top">
        <button type="button" className="story-round" onClick={onBack} aria-label="Back to the home page">
          ‹
        </button>
        <h1>Story</h1>
        {view && (
          <span className="story-pill stars-count">
            <Stars filled={1} of={1} />
            {total}/{view.levels.length * 3}
          </span>
        )}
        {nuggets !== null && (
          <span className="story-pill">
            <Nugget size={18} />
            {nuggets.toLocaleString("en-US")}
          </span>
        )}
      </header>
      {error && <p className="card error-card">{error}</p>}
      {!view && !error && <p className="center">Opening the mine…</p>}
      {view && <Descent view={view} onLevel={setOpen} />}
      {open && view && (
        <LevelSheet
          level={open}
          view={view}
          state={levelState(view, open)}
          race={race}
          busy={busy}
          onPlay={() => play(open)}
          onClose={() => setOpen(null)}
        />
      )}
    </div>
  );
}

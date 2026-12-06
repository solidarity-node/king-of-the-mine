import { AnyRace, type CampaignView, type LevelDef, type Race } from "@kingofthemine/core";
import { RaceArt } from "../ui/RaceArt.tsx";
import { botLevelNames, gems, raceName, seconds } from "../lib/names.ts";
import { goalText, rulesOf, secondGoal, twistsOf, type LevelState } from "./goals.ts";
import { Stars } from "./Stars.tsx";
import { TwistChips } from "./TwistChips.tsx";

/** The words of the sheet's big button. */
function playLabel(level: LevelDef, state: LevelState, busy: boolean): string {
  if (state === "locked") return `Clear level ${level.n - 1} first`;
  if (busy) return "Calling the bot…";
  return state === "done" ? "Play again" : "Play";
}

/** A level's sheet: what clears it, who it faces, the stars, the rules, and Play. */
export function LevelSheet({
  level,
  view,
  state,
  race,
  busy,
  onPlay,
  onClose,
}: {
  level: LevelDef;
  view: CampaignView;
  state: LevelState;
  race: Race;
  busy: boolean;
  onPlay: () => void;
  onClose: () => void;
}) {
  const best = view.best[level.n - 1] ?? 0;
  const imposed = level.you !== undefined && level.you !== AnyRace;
  const second = secondGoal(level);
  const twists = twistsOf(level, level.stock).filter((x) => x.kind !== "must");
  return (
    <>
      <div className="sheet-backdrop" onClick={onClose} />
      <section className="story-sheet" role="dialog" aria-labelledby="story-level-title">
        <button type="button" className="story-round story-close" onClick={onClose} aria-label="Close">
          ✕
        </button>
        <small className="story-kicker">
          Level {level.n} · Chapter {level.chapter}, {view.chapters[level.chapter - 1]}
          {level.title ? " · Boss" : ""}
        </small>
        <h2 id="story-level-title">{level.name}</h2>
        {level.line && <p className="story-line">{level.line}</p>}
        <div className="story-foe">
          <RaceArt race={level.race} size={52} />
          <span>
            <b>{raceName(level.race, "")}</b>
            <small>
              you play as {raceName(imposed ? level.you : race, "")}
              {imposed && <span className="story-lock">🔒 this level</span>}
            </small>
          </span>
          <span className={`story-chip bot${level.bot}`}>{botLevelNames[level.bot]} bot</span>
        </div>
        <div className="story-goal">
          <small>To clear it</small>
          <b>{goalText(level)}</b>
          {second && (
            <div className="story-also">
              <em>AND</em> {goalText(second)}
            </div>
          )}
        </div>
        <div className="story-thresholds">
          {level.stars.map((threshold, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the thresholds are a fixed tuple: a place is a number of stars
            <span key={i}>
              <Stars n={i + 1} of={i + 1} />
              {gems(threshold)}
            </span>
          ))}
        </div>
        <p className="story-hint">
          Stars: your hoard at the end; one star at least to clear it
          {best ? ` · your best: ${best} star${best > 1 ? "s" : ""}` : ""}
        </p>
        {twists.length > 0 && (
          <>
            <TwistChips twists={twists} />
            <div className="story-legend" aria-hidden="true">
              <span className="bonus">helps you</span>
              <span className="malus">against you</span>
              <span className="ban">closed</span>
            </div>
          </>
        )}
        <div className="story-rules">
          {rulesOf(level).map((rule) => (
            <span key={rule}>{rule}</span>
          ))}
        </div>
        <div className="story-meta">
          <span>
            ⏱ <b>{seconds(level.seconds)}</b>
          </span>
          <span>
            First clear: <b>+{level.nuggets} nuggets</b>
            {level.title ? " and a title" : ""}
          </span>
        </div>
        <button type="button" className="story-big" disabled={state === "locked" || busy} onClick={onPlay}>
          {playLabel(level, state, busy)}
        </button>
        <p className="story-note">
          Story levels give stars and nuggets, not XP or Elo.{" "}
          {view.fromChain ? "Their settings are on Gno.land, in the campaign realm." : ""}
        </p>
      </section>
    </>
  );
}

import { BotLevel, Format, type Length, type PlayerProfile } from "@kingofthemine/core";
import { lengthName, seconds } from "../lib/names.ts";
import {
  botHints,
  botLevelNames,
  formatHint,
  lengthHints,
  lengths,
  playLabel,
  playersName,
  rankedBadge,
} from "./lobbyText.ts";
import type { Waiting } from "./useFindPlayer.ts";

/** A row of choices, one of them picked, with its hint under it. */
function Choice<T extends number>({
  label,
  aria,
  options,
  value,
  name,
  onPick,
  hint,
}: {
  label: string;
  aria: string;
  options: T[];
  value: T;
  name: (option: T) => string;
  onPick: (option: T) => void;
  hint: string | undefined;
}) {
  return (
    <div className="home-field">
      <span className="home-field-label">{label}</span>
      <div className="home-seg" role="radiogroup" aria-label={aria}>
        {options.map((option) => (
          <button
            type="button"
            key={option}
            role="radio"
            aria-checked={value === option}
            className={value === option ? "on" : ""}
            onClick={() => onPick(option)}
          >
            {name(option)}
          </button>
        ))}
      </div>
      <small className="home-field-hint">{hint}</small>
    </div>
  );
}

/** The Online or Bots panel of the home page: the bots' level, the length, the format, and the button that plays. */
export function MatchPanel({
  bots,
  profile,
  rankedNow,
  signedIn,
  level,
  onLevel,
  length,
  onLength,
  format,
  onFormat,
  finding,
  now,
  busy,
  lock,
  choice,
  onPlay,
  onStopFinding,
}: {
  bots: boolean;
  profile: PlayerProfile | null;
  rankedNow: boolean;
  signedIn: boolean;
  level: BotLevel;
  onLevel: (level: BotLevel) => void;
  length: Length;
  onLength: (length: Length) => void;
  format: Format;
  onFormat: (format: Format) => void;
  finding: Waiting | null;
  now: number;
  busy: boolean;
  /** The level the race picked needs, or 0. */
  lock: number;
  /** The match chosen, in words, for screen readers. */
  choice: string;
  onPlay: () => void;
  onStopFinding: () => void;
}) {
  return (
    <section className="home-play" aria-label={bots ? "Vs bots" : "Online"}>
      <div className="home-play-head">
        <b>{bots ? "Vs bots" : "Vs players"}</b>
        {bots && <span className="home-badge">Practice · unranked</span>}
        {!bots && profile && (
          <span className={`home-badge ${rankedNow ? "ranked" : ""}`}>
            {rankedBadge(rankedNow, signedIn, profile.rankedLevel)}
          </span>
        )}
      </div>
      {bots && (
        <Choice
          label="Bots"
          aria="How well the bots play"
          options={[BotLevel.Easy, BotLevel.Normal, BotLevel.Hard]}
          value={level}
          name={(option) => botLevelNames[option] ?? ""}
          onPick={onLevel}
          hint={botHints[level]}
        />
      )}
      <div className="home-seg-row">
        <Choice
          label="Length"
          aria="Length"
          options={lengths}
          value={length}
          name={lengthName}
          onPick={onLength}
          hint={lengthHints[length]}
        />
        <Choice
          label="Players"
          aria="Players"
          options={[Format.Duel, Format.Teams]}
          value={format}
          name={playersName}
          onPick={onFormat}
          hint={formatHint(format, bots)}
        />
      </div>
      {finding && !bots ? (
        <div className="home-finding" aria-live="polite">
          <b>Looking for a player… {seconds(Math.max(0, now - finding.since))}</b>
          <small>
            {finding.botsAt > now
              ? `Bots fill the empty seats in ${seconds(finding.botsAt - now)}.`
              : "Bots are taking the empty seats."}{" "}
            Ranked players meet each other first.
          </small>
          <button type="button" className="btn ghost small" onClick={onStopFinding}>
            Cancel
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="home-go gold"
          disabled={busy || lock > 0}
          onClick={onPlay}
          aria-label={`${bots ? "Play vs bots" : "Find a player"}: ${choice}`}
        >
          <span>
            <b>{playLabel(lock, busy, bots)}</b>
            <small>{bots ? "Starts at once" : "Bots fill the empty seats after a while"}</small>
          </span>
          <span className="home-go-arrow" aria-hidden="true">
            ›
          </span>
        </button>
      )}
    </section>
  );
}

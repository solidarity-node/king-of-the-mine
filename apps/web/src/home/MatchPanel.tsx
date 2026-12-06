import { BotLevel, Format, type Length, type PlayerProfile } from "@kingofthemine/core";
import { botLevelNames, lengthName, seconds } from "../lib/names.ts";
import { botHints, formatHint, lengthHints, playLabel, playersName, rankedBadge } from "./homeText.ts";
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

/** What the player picks for the next match on the home page. */
export interface MatchPicks {
  /** How well the bots play, against bots. */
  level: BotLevel;
  length: Length;
  format: Format;
}

/** The Online or Bots panel of the home page: the bots' level, the length, the format, and the button that plays. */
export function MatchPanel({
  bots,
  profile,
  rankedNow,
  signedIn,
  picks,
  onPick,
  lengths,
  lengthSeconds,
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
  picks: MatchPicks;
  /** Changes one pick, or more. */
  onPick: (change: Partial<MatchPicks>) => void;
  /** The lengths a new match may have now, from the server. */
  lengths: Length[];
  /** How long a match of each length lasts (HelpFacts.seconds); undefined until it is read. */
  lengthSeconds: readonly number[] | undefined;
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
          value={picks.level}
          name={(option) => botLevelNames[option] ?? ""}
          onPick={(level) => onPick({ level })}
          hint={botHints[picks.level]}
        />
      )}
      <div className="home-seg-row">
        <Choice
          label="Length"
          aria="Length"
          options={lengths}
          value={picks.length}
          name={(option) => lengthName(option, lengthSeconds)}
          onPick={(length) => onPick({ length })}
          hint={lengthHints[picks.length]}
        />
        <Choice
          label="Players"
          aria="Players"
          options={[Format.Duel, Format.Teams]}
          value={picks.format}
          name={playersName}
          onPick={(format) => onPick({ format })}
          hint={formatHint(picks.format, bots)}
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

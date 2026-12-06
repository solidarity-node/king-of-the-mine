// The sheets of the home page's list that deal with matches: creating one
// anyone can join, the open matches, and the player's own.
import { Format, type Length, type OpenMatch, type PlayerMatch, type Race } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { formatName, lengthName, seconds } from "../lib/names.ts";
import { playersName, statusText, unfinished } from "./homeText.ts";

/** A match anyone can join: what it will be, and the button that creates it. */
export function CreateMatchSheet({
  race,
  raceName,
  format,
  length,
  lengthSeconds,
  disabled,
  onCreate,
}: {
  race: Race;
  raceName: string;
  format: Format;
  length: Length;
  /** How long a match of each length lasts (HelpFacts.seconds); undefined until it is read. */
  lengthSeconds: readonly number[] | undefined;
  disabled: boolean;
  onCreate: () => void;
}) {
  return (
    <div className="home-sheet">
      <p>
        Anyone finds it in <b>Join</b>, or you send its number. To play with a friend only, invite them from{" "}
        <b>Friends</b>. Bots can fill the empty seats while you wait.
      </p>
      <div className="arow">
        <RaceArt race={race} size={40} />
        <span className="arow-text">
          <b>
            {playersName(format)}, {lengthName(length, lengthSeconds)}
          </b>
          <small>As {raceName}, as picked on this page. Nobody sees your race before the match is full.</small>
        </span>
      </div>
      <button type="button" className="btn primary big" disabled={disabled} onClick={onCreate}>
        Create match
      </button>
    </div>
  );
}

/** The matches waiting for players, each with its Join button. */
export function OpenMatchesSheet({
  matches,
  lengthSeconds,
  now,
  disabled,
  joinLabel,
  onJoin,
}: {
  /** Null while they load. */
  matches: OpenMatch[] | null;
  /** How long a match of each length lasts (HelpFacts.seconds); undefined until it is read. */
  lengthSeconds: readonly number[] | undefined;
  now: number;
  disabled: boolean;
  joinLabel: string;
  onJoin: (id: number) => void;
}) {
  return (
    <div className="arows">
      {matches === null && <p className="hint">Loading…</p>}
      {matches?.length === 0 && <p className="hint">No open match right now. Create one, or play vs bots.</p>}
      {matches?.map((match) => {
        const free = match.seats - match.taken;
        return (
          <div key={match.id} className="arow">
            <Art name={match.format === Format.Teams ? "rats" : "raid"} size={40} />
            <span className="arow-text">
              <b>Match #{match.id}</b>
              <small>
                {formatName(match.format)}, {lengthName(match.length, lengthSeconds)}, {free}{" "}
                {free === 1 ? "seat" : "seats"} left, closes in {seconds(match.lobbyDeadline - now)}
              </small>
            </span>
            <span className="arow-buttons">
              <button type="button" className="buy" disabled={disabled} onClick={() => onJoin(match.id)}>
                {joinLabel}
              </button>
            </span>
          </div>
        );
      })}
    </div>
  );
}

/** The player's matches, newest first, each with its Open button. */
export function MyMatchesSheet({
  matches,
  lengthSeconds,
  onOpen,
}: {
  matches: PlayerMatch[] | null;
  /** How long a match of each length lasts (HelpFacts.seconds); undefined until it is read. */
  lengthSeconds: readonly number[] | undefined;
  onOpen: (id: number) => void;
}) {
  return (
    <div className="arows">
      {matches?.length === 0 && <p className="hint">No match yet: play vs bots for your first.</p>}
      {[...(matches ?? [])]
        .sort((x, y) => y.id - x.id)
        .map((match) => (
          <div key={match.id} className="arow">
            <Art name={unfinished(match) ? "raid" : "gem"} size={40} />
            <span className="arow-text">
              <b>Match #{match.id}</b>
              <small>
                {formatName(match.format)}, {lengthName(match.length, lengthSeconds)}, {statusText[match.status]}
              </small>
            </span>
            <span className="arow-buttons">
              <button type="button" className="buy" onClick={() => onOpen(match.id)}>
                Open
              </button>
            </span>
          </div>
        ))}
    </div>
  );
}

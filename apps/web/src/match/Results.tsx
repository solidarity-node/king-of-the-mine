import type { MatchView, PlayerProfile, SummaryPlayer } from "@kingofthemine/core";
import { RaceArt } from "../ui/RaceArt.tsx";
import { matchPage } from "../lib/chainLinks.ts";
import { gems, playerName, raceName } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";
import { XpGained } from "../profile/Progress.tsx";
import { useProfile } from "../profile/useProfile.ts";
import { BrokenGem, Celebration, Trophy } from "./ResultArt.tsx";
import { ChallengesDone } from "./ResultChallenges.tsx";
import { profileShowsResult, ratingTone, resultWords, sideScore, signedRating } from "./resultText.ts";

// The end of a match: a big Victory or Defeat (or Draw) first, with the two
// scores side by side and the rating won or lost, then the detail in 2v2.
// Everything comes from the settled match (summary, winner, surrenderTeam). For
// a ranked match of "Find a player", the server then writes the result on
// chain, with the ratings, and the screen links to it; the game server keeps
// the others.

export function Results({
  view,
  myId,
  onLeave,
  session,
  before,
}: {
  view: MatchView;
  myId: number | null;
  onLeave: () => void;
  session: Session;
  /** The player's level when the match opened. */
  before: PlayerProfile | null;
}) {
  const summary = view.summary ?? [];
  const { outcome, mySummary, us, them, ourName, theirName, title, line } = resultWords(view, myId);
  // The level is read once; once the result is on chain, every few seconds until it shows the experience it gave, then no more.
  const profile = useProfile(session, view.recorded ? 3_000 : null, (fresh) =>
    profileShowsResult(fresh, before, mySummary?.xp),
  );
  // The winners who own the Victory wiggle of the shop: their mascots celebrate.
  const wiggles = new Set(
    (view.players ?? [])
      .filter((seat) => seat.team === view.winner && seat.decorations?.victory === "wiggle")
      .map((seat) => seat.playerId),
  );
  const rating = mySummary && view.ranked ? mySummary.eloDelta : null;

  return (
    <>
      <section className={`result-hero ${outcome}`} aria-live="polite">
        {outcome === "victory" && <Celebration />}
        <div className="result-emblem">
          {outcome === "defeat" ? <BrokenGem /> : <Trophy dim={outcome !== "victory"} />}
        </div>
        <h2 className="result-title">{title}</h2>
        <p className="result-line">{line}</p>
        <div className="result-scores">
          <Side name={ourName} players={us} total={sideScore(us)} isMine={!!mySummary} wiggles={wiggles} />
          <span className="result-vs">vs</span>
          <Side name={theirName} players={them} total={sideScore(them)} isMine={false} wiggles={wiggles} />
        </div>
        {rating !== null && <p className={`result-rating ${ratingTone(rating)}`}>{signedRating(rating)} rating</p>}
        {view.recorded && mySummary?.xp !== undefined && (
          <XpGained gained={mySummary.xp} profile={profile} before={before} />
        )}
        <p className="result-chain">
          <ChainNote view={view} />
        </p>
        <button type="button" className="btn primary big" onClick={onLeave}>
          {outcome === "defeat" ? "Try again" : "Play again"}
        </button>
      </section>

      {mySummary && <ChallengesDone session={session} matchId={view.id} />}

      {summary.length > 2 && <ScoresTable view={view} summary={summary} myId={myId} />}
    </>
  );
}

/** Where the result is kept: on the game server, on chain, or on its way there. */
function ChainNote({ view }: { view: MatchView }) {
  if (!view.onChain) return "Unranked: the game server keeps this result.";
  if (!view.recorded) return "Saving the result on chain…";
  return (
    <a href={matchPage(view.id)} target="_blank" rel="noreferrer">
      Result saved on chain ↗
    </a>
  );
}

/** The scores of every player, in 2v2. */
function ScoresTable({ view, summary, myId }: { view: MatchView; summary: SummaryPlayer[]; myId: number | null }) {
  return (
    <section className="card results">
      <h3>Scores</h3>
      <table>
        <thead>
          <tr>
            <th>Player</th>
            <th>Team</th>
            <th>Race</th>
            <th>Gems</th>
            <th>Rating</th>
          </tr>
        </thead>
        <tbody>
          {summary.map((player) => (
            <tr key={player.playerId} className={player.playerId === myId ? "me" : ""}>
              <td>{player.playerId === myId ? "You" : playerName(player)}</td>
              <td>{player.team + 1}</td>
              <td className="who">
                <RaceArt race={player.race} size={28} />
                {raceName(player.race)}
              </td>
              <td>{gems(player.score)}</td>
              <td>{view.ranked ? signedRating(player.eloDelta) : "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** One side of the final score: the race mascots and the team's gems. A winner with the Victory wiggle celebrates. */
function Side({
  name,
  players,
  total,
  isMine,
  wiggles,
}: {
  name: string;
  players: SummaryPlayer[];
  total: number;
  isMine: boolean;
  wiggles: Set<number>;
}) {
  return (
    <div className={`result-side ${isMine ? "me" : ""}`}>
      <span className="result-mascots">
        {players.map((player) =>
          wiggles.has(player.playerId) ? (
            <span key={player.playerId} className="result-wiggle">
              <RaceArt race={player.race} size={players.length > 1 ? 40 : 56} />
            </span>
          ) : (
            <RaceArt key={player.playerId} race={player.race} size={players.length > 1 ? 40 : 56} />
          ),
        )}
      </span>
      <b>{name}</b>
      <span className="result-gems">
        {gems(total)} <span aria-hidden="true">💎</span>
      </span>
    </div>
  );
}

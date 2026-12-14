import { useEffect, useState, type ReactNode } from "react";
import { RankingBoard, type HelpFacts, type PlayerCard, type Ranking, type RankedPlayer } from "@kingofthemine/core";
import { Avatar, avatarIndex } from "../ui/Avatar.tsx";
import { rankingPage } from "../lib/chainLinks.ts";
import { count, playerName } from "../lib/names.ts";
import { seasonText } from "../lib/season.ts";
import type { Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";

// The rankings of the chain: the rating in 1v1, in
// 2v2, and the level. Only players who signed in are ranked. The ratings
// are the season's: each season starts every player again from the
// starting rating. The server reads the chain and keeps each answer a few
// seconds; the app shows the season, the top ten and where the player
// stands.

const tabs = [
  { board: RankingBoard.Duel, label: "1v1 rating" },
  { board: RankingBoard.Teams, label: "2v2 rating" },
  { board: RankingBoard.Level, label: "Level" },
];

/** The ranking's rules, from the server (GET /help): the level of a ranked match, the rating before the first one. */
type RankingFacts = Pick<HelpFacts, "rankedLevel" | "startingRating"> | null;

/** A rating in a format: the player's, or the starting one before their first ranked match there; null until known. */
const ratingOf = (player: RankedPlayer | null, board: RankingBoard, facts: RankingFacts) =>
  player?.ratings[board] ?? facts?.startingRating ?? null;

/** What a ranking sorts by: the rating of its format, or the experience. */
function score(
  player: RankedPlayer | null,
  board: RankingBoard,
  facts: RankingFacts,
): { value: string; label: string } {
  if (board === RankingBoard.Level) return { value: count(player?.xp ?? 0), label: "XP" };
  const rating = ratingOf(player, board, facts);
  return { value: rating === null ? "—" : count(rating), label: "rating" };
}

export const rankingOnChainUrl = rankingPage();

export function RankingBoardView({
  session,
  onSignIn,
  onPlayer,
}: {
  session: Session;
  onSignIn?: () => void;
  onPlayer?: (playerId: number) => void;
}) {
  const [board, setBoard] = useState(RankingBoard.Duel);
  const [ranking, setRanking] = useState<Ranking | null>(null);
  const [failed, setFailed] = useState(false);
  const facts = useHelpFacts(session.server);

  useEffect(() => {
    let alive = true;
    const read = () =>
      session.server
        .ranking(board)
        .then((fresh) => {
          if (!alive) return;
          setRanking(fresh);
          setFailed(false);
        })
        .catch(() => alive && setFailed(true));
    setFailed(false);
    void read();
    const timer = setInterval(read, 30_000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [session, board]);

  const shown = ranking?.board === board ? ranking : null;
  const you = shown?.you ?? null;
  const youInTop = !!you && !!shown?.players.some((row) => row.playerId === you.playerId);

  return (
    <div className="ranking">
      <div className="ranking-tabs" role="tablist" aria-label="Rankings">
        {tabs.map((tab) => (
          <button
            type="button"
            key={tab.board}
            role="tab"
            aria-selected={tab.board === board}
            className={tab.board === board ? "on" : ""}
            onClick={() => setBoard(tab.board)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {ranking && board !== RankingBoard.Level && (
        <p className="ranking-season">{seasonText(ranking.season, Math.floor(Date.now() / 1000))}</p>
      )}
      <ol aria-live="polite">
        {!shown && (
          <li className="ranking-note">{failed ? "The ranking cannot be read right now." : "Reading the ranking…"}</li>
        )}
        {shown && shown.players.length === 0 && <li className="ranking-note">Nobody yet: be the first.</li>}
        {shown?.players.map((row) => (
          <Row
            key={row.playerId}
            rank={String(row.rank)}
            player={row}
            board={board}
            facts={facts}
            you={row.playerId === you?.playerId}
            onOpen={onPlayer}
          />
        ))}
        {shown && !youInTop && <YouRow you={you} board={board} facts={facts} onSignIn={onSignIn} onOpen={onPlayer} />}
      </ol>
      <p className="ranking-foot">
        {shown && shown.total > 0 && `${count(shown.total)} ranked. `}
        Ratings and levels are kept on the Gno.land chain: nobody can fake them.{" "}
        <a href={rankingOnChainUrl} target="_blank" rel="noreferrer">
          See it on chain ↗
        </a>
      </p>
    </div>
  );
}

function Row({
  rank,
  player,
  board,
  facts,
  you,
  onOpen,
}: {
  rank: string;
  player: RankedPlayer;
  board: RankingBoard;
  facts: RankingFacts;
  you?: boolean;
  onOpen?: (playerId: number) => void;
}) {
  const shown = score(player, board, facts);
  const cells = (
    <>
      <span className={`ranking-rank r${rank}`}>{rank}</span>
      <Avatar index={avatarIndex(player)} size={36} />
      <span className="ranking-who">
        <b>
          {playerName(player)}
          {you && " (you)"}
        </b>
        <small>
          <span className={`ranking-level ${player.frame}`}>Lv {player.level}</span> {player.title}
        </small>
      </span>
      <span className="ranking-score">
        {shown.value}
        <small>{shown.label}</small>
      </span>
    </>
  );
  // A tap opens the player's card (Card.tsx).
  return onOpen ? (
    <li className={`hit ${you ? "you" : ""}`}>
      <button
        type="button"
        className="ranking-hit"
        onClick={() => onOpen(player.playerId)}
        aria-label={`${playerName(player)}: open the card`}
      >
        {cells}
      </button>
    </li>
  ) : (
    <li className={you ? "you" : ""}>{cells}</li>
  );
}

/** The player of the session, below the top: their rank, or how to enter the ranking. */
function YouRow({
  you,
  board,
  facts,
  onSignIn,
  onOpen,
}: {
  you: PlayerCard | null;
  board: RankingBoard;
  facts: RankingFacts;
  onSignIn?: () => void;
  onOpen?: (playerId: number) => void;
}) {
  const rank = you?.ranks[board] ?? 0;
  if (you && rank > 0) return <Row rank={`#${rank}`} player={you} board={board} facts={facts} you onOpen={onOpen} />;

  let how: ReactNode;
  if (!you?.ranked) {
    how = onSignIn ? (
      <button type="button" className="ranking-link" onClick={onSignIn}>
        Sign in to enter
      </button>
    ) : (
      "Sign in to enter"
    );
  } else if (board === RankingBoard.Level) how = "Finish a match to enter";
  else if (facts && you.level < facts.rankedLevel) how = `Reach level ${facts.rankedLevel} to play ranked`;
  else how = "Play a ranked match to enter";

  const yours = score(you, board, facts);
  // Before their first ranked match in the format, the player has the starting rating: theirs "to start".
  const unplayed = board !== RankingBoard.Level && !!facts && ratingOf(you, board, facts) === facts.startingRating;
  return (
    <li className="you">
      <span className="ranking-rank">You</span>
      <Avatar index={you ? avatarIndex(you) : 0} size={36} />
      <span className="ranking-who">
        <b>{you?.name || "You"}</b>
        <small>{how}</small>
      </span>
      <span className="ranking-score">
        {yours.value}
        <small>{unplayed ? "to start" : yours.label}</small>
      </span>
    </li>
  );
}

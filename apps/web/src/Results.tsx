import { useEffect, useState } from "react";
import { artDataUrl, type ArtName, type MatchChallenges, type MatchView, type PlayerProfile, type SummaryPlayer } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";
import { Art } from "./Art.tsx";
import { Medal, Nugget } from "./Looks.tsx";
import { config } from "./config.ts";
import { gems, raceName } from "./names.ts";
import { XpGained, useProfile } from "./Progress.tsx";
import type { Session } from "./session.ts";

// The end of a match: a big Victory or Defeat (or Draw) first, with the two
// scores side by side and the rating won or lost, then the detail in 2v2.
// Everything comes from the settled match (summary, winner, forfeitTeam). For
// a ranked match of "Find a player", the server then writes the result on
// chain, with the ratings, and the screen links to it; the game server keeps
// the others.

type Outcome = "victory" | "defeat" | "draw" | "over";

const playerName = (p: SummaryPlayer) => p.name || `Player #${p.playerId}`;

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
  // Read the level often until the result, and the experience it gave, are on chain.
  const profile = useProfile(session, view.recorded ? 3_000 : 60_000);
  const summary = view.summary ?? [];
  const mine = summary.find((p) => p.playerId === myId);
  const outcome: Outcome = view.winner === -1 ? "draw" : !mine ? "over" : view.winner === mine.team ? "victory" : "defeat";
  const myTeam = mine?.team ?? view.winner ?? 0;
  const us = summary.filter((p) => p.team === myTeam);
  const them = summary.filter((p) => p.team !== myTeam);
  const score = (players: SummaryPlayer[]) => players.reduce((n, p) => n + p.score, 0);
  // The winners who own the Victory wiggle of the shop: their mascots celebrate.
  const wiggles = new Set((view.players ?? []).filter((s) => s.team === view.winner && s.decorations?.victory === "wiggle").map((s) => s.playerId));
  const margin = Math.abs(score(us) - score(them));
  // "Bob" or "The other team" to start a sentence, "Bob" or "the other team" inside one.
  const theirName = them.length === 1 && them[0] ? playerName(them[0]) : "The other team";
  const theirs = them.length === 1 ? theirName : "the other team";
  const ourName = mine ? "You" : us.length === 1 && us[0] ? playerName(us[0]) : `Team ${myTeam + 1}`;
  const gaveUp = view.forfeitTeam >= 0;

  let title = "";
  let line = "";
  switch (outcome) {
    case "victory":
      title = "Victory!";
      line = gaveUp ? `${theirName} gave up!` : margin === 0 ? "Same gems, but you mined more." : `You hoarded ${gems(margin)} more gems than ${theirs}.`;
      break;
    case "defeat":
      title = "Defeat";
      line = gaveUp && view.forfeitTeam === myTeam ? "You gave up." : margin === 0 ? `Same gems, but ${theirs} mined more.` : `${theirName} hoarded ${gems(margin)} more gems.`;
      break;
    case "draw":
      title = "Draw";
      line = "Same gems, same mining: nobody wins.";
      break;
    case "over":
      title = `Team ${(view.winner ?? 0) + 1} wins`;
      line = `By ${gems(margin)} gems.`;
      break;
  }
  const rating = mine && view.ranked ? mine.eloDelta : null;

  return (
    <>
      <section className={`result-hero ${outcome}`} aria-live="polite">
        {outcome === "victory" && <Celebration />}
        <div className="result-emblem">{outcome === "defeat" ? <BrokenGem /> : <Trophy dim={outcome !== "victory"} />}</div>
        <h2 className="result-title">{title}</h2>
        <p className="result-line">{line}</p>
        <div className="result-scores">
          <Side name={ourName} players={us} total={score(us)} mine={!!mine} wiggles={wiggles} />
          <span className="result-vs">vs</span>
          <Side name={theirName} players={them} total={score(them)} mine={false} wiggles={wiggles} />
        </div>
        {rating !== null && (
          <p className={`result-rating ${rating > 0 ? "up" : rating < 0 ? "down" : ""}`}>
            {rating > 0 ? `+${rating}` : rating} rating
          </p>
        )}
        {view.recorded && mine?.xp !== undefined && <XpGained gained={mine.xp} profile={profile} before={before} />}
        <p className="result-chain">
          {!view.onChain ? (
            "Unranked: the game server keeps this result."
          ) : view.recorded ? (
            <a href={`${config.gnowebUrl}${config.gamePath.replace(/^gno\.land/, "")}:match/${view.id}`} target="_blank" rel="noreferrer">
              Result saved on chain ↗
            </a>
          ) : (
            "Saving the result on chain…"
          )}
        </p>
        <button className="btn primary big" onClick={onLeave}>
          {outcome === "defeat" ? "Try again" : "Play again"}
        </button>
      </section>

      {mine && <ChallengesDone session={session} matchId={view.id} />}

      {summary.length > 2 && (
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
              {summary.map((p) => (
                <tr key={p.playerId} className={p.playerId === myId ? "me" : ""}>
                  <td>{p.playerId === myId ? "You" : playerName(p)}</td>
                  <td>{p.team + 1}</td>
                  <td className="who">
                    <RaceArt race={p.race} size={28} />
                    {raceName(p.race)}
                  </td>
                  <td>{gems(p.score)}</td>
                  <td>{view.ranked ? (p.eloDelta > 0 ? `+${p.eloDelta}` : p.eloDelta) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}

/** One side of the final score: the race mascots and the team's gems. A winner with the Victory wiggle celebrates. */
function Side({ name, players, total, mine, wiggles }: { name: string; players: SummaryPlayer[]; total: number; mine: boolean; wiggles: Set<number> }) {
  return (
    <div className={`result-side ${mine ? "me" : ""}`}>
      <span className="result-mascots">
        {players.map((p) =>
          wiggles.has(p.playerId) ? (
            <span key={p.playerId} className="result-wiggle">
              <RaceArt race={p.race} size={players.length > 1 ? 40 : 56} />
            </span>
          ) : (
            <RaceArt key={p.playerId} race={p.race} size={players.length > 1 ? 40 : 56} />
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

/** Golden rays turning behind the trophy, and gems raining down. */
function Celebration() {
  const [drops] = useState(() =>
    Array.from({ length: 18 }, (_, i) => ({
      id: i,
      left: Math.random() * 100,
      delay: Math.random() * 2.4,
      duration: 2.2 + Math.random() * 1.6,
      size: 14 + Math.random() * 14,
    })),
  );
  return (
    <div className="result-party" aria-hidden="true">
      <div className="result-rays" />
      {drops.map((d) => (
        <img
          key={d.id}
          className="result-drop"
          src={artDataUrl("gem")}
          alt=""
          style={{ left: `${d.left}%`, width: d.size, height: d.size, animationDelay: `${d.delay}s`, animationDuration: `${d.duration}s` }}
        />
      ))}
    </div>
  );
}

function Trophy({ dim }: { dim: boolean }) {
  return (
    <svg viewBox="0 0 120 120" className={dim ? "dim" : ""} aria-hidden="true">
      <path d="M32 28 H14 C12 50 24 60 38 62" fill="none" stroke="#160f24" strokeWidth="12" strokeLinecap="round" />
      <path d="M88 28 H106 C108 50 96 60 82 62" fill="none" stroke="#160f24" strokeWidth="12" strokeLinecap="round" />
      <path d="M32 28 H14 C12 50 24 60 38 62" fill="none" stroke="#f2c14e" strokeWidth="5" strokeLinecap="round" />
      <path d="M88 28 H106 C108 50 96 60 82 62" fill="none" stroke="#f2c14e" strokeWidth="5" strokeLinecap="round" />
      <rect x="51" y="74" width="18" height="18" fill="#d9a531" stroke="#160f24" strokeWidth="5" />
      <path d="M30 16 H90 V42 C90 64 77 78 60 78 C43 78 30 64 30 42 Z" fill="#f2c14e" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
      <path d="M40 24 V42 C40 52 44 60 49 65" fill="none" stroke="#fff3c4" strokeWidth="5" strokeLinecap="round" opacity="0.85" />
      <polygon points="60,30 71,42 60,58 49,42" fill="#b48cff" stroke="#160f24" strokeWidth="4" strokeLinejoin="round" />
      <rect x="34" y="90" width="52" height="16" rx="5" fill="#8f5bd6" stroke="#160f24" strokeWidth="5" />
    </svg>
  );
}

function BrokenGem() {
  return (
    <svg viewBox="0 0 120 120" aria-hidden="true">
      <path d="M22 100 Q60 86 98 100 L92 114 L28 114 Z" fill="#2a1c40" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
      <g transform="rotate(-10 44 60)">
        <polygon points="58,12 30,40 44,98 54,66 46,46" fill="#7a6b8f" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
        <polygon points="58,12 46,46 40,36" fill="#a497b5" />
      </g>
      <g transform="rotate(12 76 62)">
        <polygon points="64,14 92,42 74,100 64,68 72,48" fill="#5a4d6e" stroke="#160f24" strokeWidth="5" strokeLinejoin="round" />
      </g>
      <g fill="#a497b5" stroke="#160f24" strokeWidth="3">
        <polygon points="54,104 60,96 64,104" />
        <polygon points="82,96 88,90 90,98" />
      </g>
    </svg>
  );
}

/**
 * What the match did for the player's challenges: the server counts
 * it when it settles the match, a few seconds after the end. The bars fill
 * from before the match to after it.
 */
function ChallengesDone({ session, matchId }: { session: Session; matchId: number }) {
  const [report, setReport] = useState<MatchChallenges | null>(null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    let alive = true;
    let tries = 0;
    const read = () => {
      session.server
        .matchChallenges(matchId)
        .then((r) => {
          if (!alive) return;
          if (r) {
            setReport(r);
            setTimeout(() => alive && setFilled(true), 400);
          } else if (++tries < 30) setTimeout(read, 2000);
        })
        .catch(() => alive && ++tries < 30 && setTimeout(read, 4000));
    };
    read();
    return () => {
      alive = false;
    };
  }, [session, matchId]);

  if (!report || (report.daily.length === 0 && report.badges.length === 0 && report.nuggets === 0)) return null;
  return (
    <section className="card results result-challenges" aria-live="polite">
      <h3>Challenges</h3>
      {report.daily.map((d) => {
        const at = filled ? d.to : d.from;
        return (
          <div key={d.title} className="result-challenge">
            <Art name={d.art as ArtName} size={34} />
            <b>{d.title}</b>
            <small>{at >= d.of ? "Done ✓" : `${at.toLocaleString("en-US")} / ${d.of.toLocaleString("en-US")}`}</small>
            <span className={`board-prog ${at >= d.of ? "done" : ""}`} aria-hidden="true">
              <span style={{ width: `${Math.min(100, (at / d.of) * 100)}%` }} />
            </span>
          </div>
        );
      })}
      {report.badges.map((b) => (
        <div key={`${b.name}-${b.tier}`} className="result-badge">
          <Medal art={b.art} tier={b.tier} size={52} />
          <span>
            <b>New medal: {b.name}</b>
            <small>It gives {b.reward}</small>
          </span>
        </div>
      ))}
      <p className="result-challenge-sum">
        {report.xp > 0 && <span className="pill-xp">+{report.xp} XP, with the result</span>}
        {report.nuggets > 0 && (
          <span className="pill-nug">
            <Nugget size={14} />+{report.nuggets} nuggets
          </span>
        )}
      </p>
    </section>
  );
}

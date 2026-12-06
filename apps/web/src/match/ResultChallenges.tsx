import { useEffect, useState } from "react";
import type { MatchChallenges } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { artOr } from "../lib/artName.ts";
import { Medal, Nugget } from "../ui/Rewards.tsx";
import { count } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";

/**
 * What the match did for the player's challenges: the server counts
 * it when it settles the match, a few seconds after the end. The bars fill
 * from before the match to after it.
 */
export function ChallengesDone({ session, matchId }: { session: Session; matchId: number }) {
  const [report, setReport] = useState<MatchChallenges | null>(null);
  const [filled, setFilled] = useState(false);
  useEffect(() => {
    let alive = true;
    let tries = 0;
    const read = () => {
      session.server
        .matchChallenges(matchId)
        .then((fresh) => {
          if (!alive) return;
          if (fresh) {
            setReport(fresh);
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
      {report.daily.map((challenge) => {
        const at = filled ? challenge.to : challenge.from;
        return (
          <div key={challenge.title} className="result-challenge">
            <Art name={artOr(challenge.art)} size={34} />
            <b>{challenge.title}</b>
            <small>{at >= challenge.of ? "Done ✓" : `${count(at)} / ${count(challenge.of)}`}</small>
            <span className={`board-prog ${at >= challenge.of ? "done" : ""}`} aria-hidden="true">
              <span style={{ width: `${Math.min(100, (at / challenge.of) * 100)}%` }} />
            </span>
          </div>
        );
      })}
      {report.badges.map((badge) => (
        <div key={`${badge.name}-${badge.tier}`} className="result-badge">
          <Medal art={badge.art} tier={badge.tier} size={52} />
          <span>
            <b>New medal: {badge.name}</b>
            <small>It gives {badge.reward}</small>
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

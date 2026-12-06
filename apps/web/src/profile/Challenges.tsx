import { useCallback, useEffect, useState } from "react";
import { messageOf, type Achievement, type ArtName, type ChallengesView } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { useCaveColors } from "../ui/CaveScene.tsx";
import { Chest, Medal, Nugget, NuggetChip } from "../ui/Looks.tsx";
import { useNow } from "../lib/hooks.ts";
import { count } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";
import {
  candleLabel,
  firstShown,
  hoursAndMinutes,
  medalTier,
  nextThreshold,
  shelvesOf,
  streakCandles,
  streakTitle,
} from "./challengesText.ts";

// The notice board: today's three challenges are
// parchment notes pinned to the tavern's board, stamped "Done!" once
// finished; the three done open the chest. The streak is a row of candles, one lit per day
// in a row with a challenge done; the seventh gives nuggets. The other tab
// shows the achievements as medals on wooden shelves. The game server counts
// everything at the end of each match: the screen only reads it.

/** The challenges of the session's player, read again on demand. */
export function useChallenges(session: Session | null) {
  const [view, setView] = useState<ChallengesView | null>(null);
  const reload = useCallback(() => {
    if (!session) return;
    session.server
      .challenges()
      .then(setView)
      .catch(() => undefined);
  }, [session]);
  useEffect(reload, [reload]);
  return { view, setView, reload };
}

export function ChallengesScreen({
  session,
  view,
  onChange,
  onBack,
  onShop,
}: {
  session: Session;
  view: ChallengesView | null;
  onChange: (v: ChallengesView) => void;
  onBack: () => void;
  onShop: () => void;
}) {
  useCaveColors();
  useEffect(() => {
    window.scrollTo(0, 0); // a block: scrollTo returns a promise in some browsers, which an effect must not
  }, []);
  const [tab, setTab] = useState<"today" | "achievements">("today");
  const [error, setError] = useState<string | null>(null);
  const earned = view?.achievements.filter((achievement) => achievement.got > 0).length ?? 0;

  return (
    <div className="mcard-screen board-screen">
      <header className="mcard-bar">
        <button type="button" className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>Challenges</h1>
        {view && <NuggetChip nuggets={view.nuggets} onClick={onShop} />}
      </header>
      <div className="board-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "today"}
          className={tab === "today" ? "on" : ""}
          onClick={() => setTab("today")}
        >
          Today
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "achievements"}
          className={tab === "achievements" ? "on" : ""}
          onClick={() => setTab("achievements")}
        >
          Achievements · {earned}
        </button>
      </div>
      {!view && <p className="center">Reading your challenges…</p>}
      {error && <p className="error banner">{error}</p>}
      {view && tab === "today" && (
        <TodaysChallenges session={session} view={view} onChange={onChange} onError={setError} onShop={onShop} />
      )}
      {view && tab === "achievements" && <Shelves achievements={view.achievements} />}
    </div>
  );
}

/** Today's challenges: the three notes, the chest, and the streak's candles. */
function TodaysChallenges({
  session,
  view,
  onChange,
  onError,
  onShop,
}: {
  session: Session;
  view: ChallengesView;
  onChange: (v: ChallengesView) => void;
  onError: (error: string | null) => void;
  onShop: () => void;
}) {
  const now = useNow(1 / 30);
  const [opening, setOpening] = useState(false);
  const [gained, setGained] = useState<number | null>(null);
  const { chest, streak } = view;

  const open = async () => {
    setOpening(true);
    onError(null);
    try {
      onChange(await session.server.openChest());
      setGained(chest.nuggets);
    } catch (e) {
      onError(messageOf(e));
    } finally {
      setOpening(false);
    }
  };

  const candles = streakCandles(streak);
  const firstWeek = (view.achievements.find((achievement) => achievement.id === "loyal-miner")?.got ?? 0) === 0;

  return (
    <div className="board-today">
      <section className="board" aria-label="Today's challenges">
        <span className="board-plate">Today's notices</span>
        <span className="board-reset">New notices in {hoursAndMinutes(view.resetsAt - now)}</span>
        {view.daily.map((challenge) => {
          const done = challenge.n >= challenge.of;
          return (
            <div key={challenge.id} className={`board-note ${done ? "done" : ""}`}>
              <Art name={challenge.art as ArtName} size={56} />
              <b>{challenge.title}</b>
              <span className="board-count">{done ? "Done" : `${count(challenge.n)} / ${count(challenge.of)}`}</span>
              <span className={`board-prog ${done ? "done" : ""}`} aria-hidden="true">
                <span style={{ width: `${Math.min(100, (challenge.n / challenge.of) * 100)}%` }} />
              </span>
              <span className="board-gains">
                <span className="pill-xp">+{challenge.xp} XP</span>
                <span className="pill-nug">
                  <Nugget size={14} />+{challenge.nuggets}
                </span>
              </span>
              {done && <span className="board-stamp">Done!</span>}
            </div>
          );
        })}
      </section>

      <section className="board-chest">
        <Chest open={chest.opened} />
        <div>
          <b>{chest.opened ? "Opened today" : "Finish all three"}</b>
          <small>
            {chest.opened ? "A new chest comes with the new notices" : `The chest holds ${chest.nuggets} nuggets`}
          </small>
        </div>
        <button
          type="button"
          className="board-open"
          disabled={!chest.ready || chest.opened || opening}
          onClick={() => void open()}
        >
          {chest.opened ? "Opened" : "Open"}
        </button>
        {gained !== null && (
          <span className="board-fly" aria-live="polite">
            +{gained}
          </span>
        )}
      </section>

      <section className="board-streak" aria-label="Your streak">
        <div className="board-streak-head">
          <b>{streakTitle(streak.days)}</b>
          <small>
            Day 7: +{streak.prize} nuggets
            {firstWeek ? " and the Lantern frame" : ""}
          </small>
        </div>
        <div className="candles">
          {week.map((candle) => (
            <span
              key={candle}
              className={`candle ${candle < candles.lit ? "lit" : ""} ${candle === candles.today ? "today" : ""} ${candle === 6 ? "prize" : ""}`}
            >
              <i />
              <small>{candleLabel(candle, candles.today)}</small>
            </span>
          ))}
        </div>
      </section>

      <p className="board-hint">
        A challenge counts at the end of each match, bots included. XP goes on chain with the result.{" "}
        <button type="button" className="ranking-link" onClick={onShop}>
          Spend your nuggets in the shop
        </button>
      </p>
    </div>
  );
}

/** The seven candles of a week of the streak, the seventh holding the prize. */
const week = [0, 1, 2, 3, 4, 5, 6];

const tierWord = ["", "Bronze", "Silver", "Gold"];

function Shelves({ achievements }: { achievements: Achievement[] }) {
  const [selected, setSelected] = useState(() => firstShown(achievements));
  const medals = achievements.reduce((sum, achievement) => sum + achievement.got, 0);
  const all = achievements.reduce((sum, achievement) => sum + achievement.tiers.length, 0);
  const shown = achievements[selected];

  return (
    <div className="shelves-wrap">
      <p className="shelves-count">
        <b>{medals}</b> of {all} medals
      </p>
      <div className="shelves">
        {shelvesOf(achievements).map((shelf) => (
          <div key={shelf.first} className="shelf">
            {shelf.medals.map((achievement, k) => {
              const place = shelf.first + k;
              return (
                <button
                  type="button"
                  key={achievement.id}
                  className={place === selected ? "on" : ""}
                  aria-pressed={place === selected}
                  onClick={() => setSelected(place)}
                >
                  <Medal
                    art={achievement.art}
                    tier={medalTier(achievement)}
                    stars={achievement.tiers.length > 1 ? achievement.got : 0}
                  />
                  <small>{achievement.name}</small>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {shown && <MedalDetail achievement={shown} />}
    </div>
  );
}

/** The medal picked on the shelves: what it asks, its levels, and what it gives. */
function MedalDetail({ achievement }: { achievement: Achievement }) {
  const { got, tiers, medals, rewards } = achievement;
  const all = got >= tiers.length;
  const next = nextThreshold(achievement);
  return (
    <section className="medal-detail" aria-live="polite">
      <Medal art={achievement.art} tier={medalTier(achievement)} />
      <div>
        <b>{achievement.name}</b>
        <p>{achievement.what}</p>
        <span className={`board-prog ${all ? "done" : ""}`} aria-hidden="true">
          <span style={{ width: `${Math.min(100, (achievement.n / next) * 100)}%` }} />
        </span>
        {tiers.length > 1 && (
          <div className="medal-tiers">
            {tiers.map((threshold, level) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: the levels of a medal are a fixed list: its place is a level's identity
              <span key={level} className={level < got ? "got" : ""}>
                {`${tierWord[medals[level] ?? 0]} `}
                {count(threshold)}
                {level < got ? " ✓" : ""}
              </span>
            ))}
          </div>
        )}
        <small>
          {all
            ? `Earned: ${rewards.join(", ")}`
            : `${count(Math.min(achievement.n, next))} / ${count(next)} · gives ${rewards[got]}`}
        </small>
      </div>
    </section>
  );
}

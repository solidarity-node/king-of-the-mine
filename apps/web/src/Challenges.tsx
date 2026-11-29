import { useCallback, useEffect, useState } from "react";
import type { Achievement, ArtName, ChallengesView } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { useCaveColors } from "./CaveScene.tsx";
import { useNow } from "./hooks.ts";
import { Chest, Medal, Nugget, NuggetChip } from "./Looks.tsx";
import type { Session } from "./session.ts";

// The notice board (option A of
// public/mockups/challenges.html): today's three challenges are parchment
// notes pinned to the tavern's board, stamped "Done!" once finished; the
// three done open the chest. The streak is a row of candles, one lit per day
// in a row with a challenge done; the seventh gives nuggets. The other tab
// shows the achievements as medals on wooden shelves. The game server counts
// everything at the end of each match: the screen only reads it.

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const number = (n: number) => n.toLocaleString("en-US");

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

/** "7 h 12 min", "12 min". */
function countdown(seconds: number) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.ceil((s % 3600) / 60);
  return h > 0 ? `${h} h ${m} min` : `${m} min`;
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
  const earned = view?.achievements.filter((a) => a.got > 0).length ?? 0;

  return (
    <div className="mcard-screen board-screen">
      <header className="mcard-bar">
        <button className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>Challenges</h1>
        {view && <NuggetChip nuggets={view.nuggets} onClick={onShop} />}
      </header>
      <div className="board-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === "today"}
          className={tab === "today" ? "on" : ""}
          onClick={() => setTab("today")}
        >
          Today
        </button>
        <button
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
        <Today
          session={session}
          view={view}
          onChange={onChange}
          onError={setError}
          onShop={onShop}
        />
      )}
      {view && tab === "achievements" && (
        <Shelves achievements={view.achievements} />
      )}
    </div>
  );
}

function Today({
  session,
  view,
  onChange,
  onError,
  onShop,
}: {
  session: Session;
  view: ChallengesView;
  onChange: (v: ChallengesView) => void;
  onError: (e: string | null) => void;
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
      onError(message(e));
    } finally {
      setOpening(false);
    }
  };

  // The candles of this week of the streak: lit for the days done; today's is the next one when it is not done yet.
  const lit =
    streak.days === 0
      ? 0
      : streak.today
        ? ((streak.days - 1) % 7) + 1
        : streak.days % 7;
  const todayCandle = streak.today ? lit - 1 : lit;
  const firstWeek =
    (view.achievements.find((a) => a.id === "loyal-miner")?.got ?? 0) === 0;

  return (
    <div className="board-today">
      <section className="board" aria-label="Today's challenges">
        <span className="board-plate">Today's notices</span>
        <span className="board-reset">
          New notices in {countdown(view.resetsAt - now)}
        </span>
        {view.daily.map((d) => {
          const done = d.n >= d.of;
          return (
            <div key={d.id} className={`board-note ${done ? "done" : ""}`}>
              <Art name={d.art as ArtName} size={56} />
              <b>{d.title}</b>
              <span className="board-count">
                {done ? "Done" : `${number(d.n)} / ${number(d.of)}`}
              </span>
              <span
                className={`board-prog ${done ? "done" : ""}`}
                aria-hidden="true"
              >
                <span
                  style={{ width: `${Math.min(100, (d.n / d.of) * 100)}%` }}
                />
              </span>
              <span className="board-gains">
                <span className="pill-xp">+{d.xp} XP</span>
                <span className="pill-nug">
                  <Nugget size={14} />+{d.nuggets}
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
            {chest.opened
              ? "A new chest comes with the new notices"
              : `The chest holds ${chest.nuggets} nuggets`}
          </small>
        </div>
        <button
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
          <b>
            {streak.days > 0
              ? `${streak.days} day${streak.days > 1 ? "s" : ""} in a row`
              : "Start a streak today"}
          </b>
          <small>
            Day 7: +{streak.prize} nuggets
            {firstWeek ? " and the Lantern frame" : ""}
          </small>
        </div>
        <div className="candles">
          {Array.from({ length: 7 }, (_, i) => (
            <span
              key={i}
              className={`candle ${i < lit ? "lit" : ""} ${i === todayCandle ? "today" : ""} ${i === 6 ? "prize" : ""}`}
            >
              <i />
              <small>
                {i === todayCandle
                  ? "Today"
                  : i === 6
                    ? "Prize"
                    : `Day ${i + 1}`}
              </small>
            </span>
          ))}
        </div>
      </section>

      <p className="board-hint">
        A challenge counts at the end of each match, bots included. XP goes on
        chain with the result.{" "}
        <button className="ranking-link" onClick={onShop}>
          Spend your nuggets in the shop
        </button>
      </p>
    </div>
  );
}

const tierWord = ["", "Bronze", "Silver", "Gold"];

function Shelves({ achievements }: { achievements: Achievement[] }) {
  const [selected, setSelected] = useState(() =>
    Math.max(
      0,
      achievements.findIndex((a) => a.got < a.tiers.length && a.n > 0),
    ),
  );
  const medals = achievements.reduce((n, a) => n + a.got, 0);
  const all = achievements.reduce((n, a) => n + a.tiers.length, 0);
  const rows: Achievement[][] = [];
  for (let i = 0; i < achievements.length; i += 4)
    rows.push(achievements.slice(i, i + 4));
  const a = achievements[selected];

  return (
    <div className="shelves-wrap">
      <p className="shelves-count">
        <b>{medals}</b> of {all} medals
      </p>
      <div className="shelves">
        {rows.map((row, r) => (
          <div key={r} className="shelf">
            {row.map((x, k) => {
              const i = r * 4 + k;
              return (
                <button
                  key={x.id}
                  className={i === selected ? "on" : ""}
                  aria-pressed={i === selected}
                  onClick={() => setSelected(i)}
                >
                  <Medal
                    art={x.art}
                    tier={x.got > 0 ? x.medals[x.got - 1]! : 0}
                    stars={x.tiers.length > 1 ? x.got : 0}
                  />
                  <small>{x.name}</small>
                </button>
              );
            })}
          </div>
        ))}
      </div>
      {a && <MedalDetail a={a} />}
    </div>
  );
}

function MedalDetail({ a }: { a: Achievement }) {
  const all = a.got >= a.tiers.length;
  const next = a.tiers[a.got] ?? a.tiers[a.tiers.length - 1]!;
  return (
    <section className="medal-detail" aria-live="polite">
      <Medal art={a.art} tier={a.got > 0 ? a.medals[a.got - 1]! : 0} />
      <div>
        <b>{a.name}</b>
        <p>{a.what}</p>
        <span className={`board-prog ${all ? "done" : ""}`} aria-hidden="true">
          <span style={{ width: `${Math.min(100, (a.n / next) * 100)}%` }} />
        </span>
        {a.tiers.length > 1 && (
          <div className="medal-tiers">
            {a.tiers.map((t, i) => (
              <span key={i} className={i < a.got ? "got" : ""}>
                {a.tiers.length > 1 ? `${tierWord[a.medals[i]!]} ` : ""}
                {number(t)}
                {i < a.got ? " ✓" : ""}
              </span>
            ))}
          </div>
        )}
        <small>
          {all
            ? `Earned: ${a.rewards.join(", ")}`
            : `${number(Math.min(a.n, next))} / ${number(next)} · gives ${a.rewards[a.got]}`}
        </small>
      </div>
    </section>
  );
}

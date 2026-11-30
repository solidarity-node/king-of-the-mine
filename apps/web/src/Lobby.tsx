import { useEffect, useState } from "react";
import { BotLevel, Format, Length, Race, raceArt, type ArtName, type ChallengesView, type PlayerMatch, type QueueStatus, type Status } from "@clickerwars/core";
import { Art } from "./Art.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { ChampionScene } from "./ChampionScene.tsx";
import { usePending, usePolling, useNow } from "./hooks.ts";
import { GemLogo } from "./Logo.tsx";
import { formatName, lengthName, races, seconds } from "./names.ts";
import { raceLock, useProfile } from "./Progress.tsx";
import { RankingBoardView } from "./Ranking.tsx";
import type { Session } from "./session.ts";

// The home page (option C of the mockups, public/mockups/home.html): the
// cave of the match already. In the middle, your miner stands on a hoard of
// gems (ChampionScene, option 1 of public/mockups/home-art.html); the arrows
// on its sides pick the race. Below: "Play vs bots", the length as gems of
// two sizes (4 and 8 minutes; 15 minutes is closed while there are few
// players), and the format. The dock opens the rest: a match for a
// friend, the open matches to join, your matches, the ranking, and how to
// play.

type Sheet = "create" | "join" | "mine" | "ranking" | "help";

const lengths = [Length.Short, Length.Medium];
const gemSizes = [26, 40];

const statusText: Record<Status, string> = {
  lobby: "waiting for players",
  starting: "about to start",
  running: "running",
  ended: "counting the gems",
  settled: "finished",
  cancelled: "closed",
};

const unfinished = (m: PlayerMatch) => m.status !== "settled" && m.status !== "cancelled";

export function Lobby({
  session,
  onOpen,
  onSignIn,
  onPlayer,
  challenges,
  onChallenges,
  onStory,
}: {
  session: Session;
  onOpen: (id: number) => void;
  onSignIn?: () => void;
  /** Opens the card of a player of the chain, from the ranking. */
  onPlayer?: (playerId: number) => void;
  /** Today's challenges, on the wooden sign that opens the notice board. */
  challenges?: ChallengesView | null;
  onChallenges?: () => void;
  /** Opens the story map, to play its levels as the race picked here. */
  onStory?: (race: Race) => void;
}) {
  const { client, reader } = session;
  const [format, setFormat] = useState(Format.Duel);
  const [level, setLevel] = useState(BotLevel.Normal);
  const [length, setLength] = useState(Length.Short);
  const [race, setRace] = useState(Race.Gnome);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pending = usePending(client.queue);
  const busy = pending.length > 0;
  const now = useNow(1);

  const open = usePolling(() => reader.openMatches(), 3000, [reader]);
  const profile = useProfile(session);
  const mine = usePolling(() => reader.playerMatches(session.playerId), 5000, [reader, session.playerId]);
  // The newest match still going on, to get back to it.
  const current = [...(mine ?? [])].filter(unfinished).sort((a, b) => b.id - a.id)[0] ?? null;

  const run = async (action: () => Promise<number | void>, then?: (v: number) => void) => {
    setError(null);
    try {
      const v = await action();
      if (typeof v === "number" && then) then(v);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  };
  // "Find a player": the server pairs players who want the same match; bots fill the seats after a while.
  const [finding, setFinding] = useState<Extract<QueueStatus, { status: "waiting" }> | null>(null);
  const follow = (s: QueueStatus) => {
    if (s.status === "found") {
      setFinding(null);
      onOpen(s.matchId);
    } else setFinding(s.status === "waiting" ? s : null);
  };
  useEffect(() => {
    if (!finding) return;
    const timer = setInterval(() => session.server.queueStatus().then(follow).catch(() => undefined), 1500);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [finding !== null, session]);
  const findPlayer = () => run(async () => follow(await session.server.findPlayer(format, length, race)));
  const stopFinding = () => {
    setFinding(null);
    void session.server.leaveQueue().catch(() => undefined);
  };

  const playVsBots = () =>
    run(async () => {
      const id = await client.createMatch(format, length, race);
      await session.server.fillWithBots(id, level);
      return id;
    }, onOpen);

  const index = Math.max(0, races.findIndex((r) => r.race === race));
  const r = races[index]!;
  const step = (d: number) => setRace(races[(index + d + races.length) % races.length]!.race);
  const short = r.name.split(" ")[0];
  const lock = raceLock(profile, race);
  const choice = `${formatName(format)}, ${lengthName(length)}, as ${r.name}`;

  const dock: Array<{ key: Sheet; label: string; art: ArtName; count?: number }> = [
    { key: "create", label: "Create", art: "prospector" },
    { key: "join", label: "Join", art: "raid", count: open?.length ?? 0 },
    { key: "mine", label: "My matches", art: "strongbox" },
    { key: "ranking", label: "Ranking", art: "crystal-forge" },
    { key: "help", label: "How to play", art: "gem" },
  ];
  const titles: Record<Sheet, string> = {
    create: "A match for a friend",
    join: "Open matches",
    mine: "Your matches",
    ranking: "Ranking",
    help: "How to play",
  };

  return (
    <div className="home cave with-dock">
      <CaveScene />
      <h1 className="home-logo">
        <GemLogo size={40} />
        Clicker Wars
      </h1>

      <div className="home-stage">
        <button className="home-arrow prev" onClick={() => step(-1)} aria-label="Previous race">
          ‹
        </button>
        <ChampionScene race={race} />
        {lock > 0 && (
          <div className="home-lock" aria-hidden="true">
            🔒 Level {lock}
          </div>
        )}
        <button className="home-arrow next" onClick={() => step(1)} aria-label="Next race">
          ›
        </button>
      </div>
      <div className="home-who" aria-live="polite">
        <b>{r.name}</b>
        <small>{lock ? `Unlocks at level ${lock}: play matches to gain experience.` : r.perks}</small>
      </div>

      <button className="home-play" disabled={busy || lock > 0} onClick={playVsBots} aria-label={`Play vs bots: ${choice}`}>
        {busy ? "Finding bots…" : lock ? `Unlocks at level ${lock}` : "Play vs bots"}
      </button>
      {finding ? (
        <div className="home-finding" aria-live="polite">
          <b>Looking for a player… {seconds(Math.max(0, now - finding.since))}</b>
          <small>
            {finding.botsAt > now ? `Bots fill the empty seats in ${seconds(finding.botsAt - now)}.` : "Bots are taking the empty seats."} Signed-in players at level 5 meet
            each other first, for a ranked match.
          </small>
          <button className="btn ghost small" onClick={stopFinding}>
            Cancel
          </button>
        </div>
      ) : (
        <div className="home-row">
          <button className="home-find" disabled={busy || lock > 0} onClick={findPlayer}>
            Find a player
          </button>
          {onStory && (
            <button className="home-find home-story" disabled={lock > 0} onClick={() => onStory(race)}>
              Story
            </button>
          )}
        </div>
      )}

      <div className="home-picks">
        <div className="home-gems" role="radiogroup" aria-label="Length">
          {lengths.map((l, i) => (
            <button key={l} role="radio" aria-checked={length === l} className={`home-gem ${length === l ? "on" : ""}`} onClick={() => setLength(l)}>
              <Art name="gem" size={gemSizes[i]} />
              {lengthName(l)}
            </button>
          ))}
        </div>
        <div className="home-format" role="radiogroup" aria-label="Format">
          {[Format.Duel, Format.Teams].map((f) => (
            <button key={f} role="radio" aria-checked={format === f} className={format === f ? "on" : ""} onClick={() => setFormat(f)}>
              {f === Format.Duel ? "1 vs 1" : "2 vs 2"}
            </button>
          ))}
        </div>
      </div>
      <div className="home-format home-levels" role="radiogroup" aria-label="How well the bots play">
        {[BotLevel.Easy, BotLevel.Normal, BotLevel.Hard].map((l) => (
          <button key={l} role="radio" aria-checked={level === l} className={level === l ? "on" : ""} onClick={() => setLevel(l)}>
            {["Easy", "Normal", "Hard"][l]} bots
          </button>
        ))}
      </div>

      {challenges && onChallenges && <BoardSign view={challenges} onClick={onChallenges} />}

      {current && (
        <button className="home-resume" onClick={() => onOpen(current.id)}>
          <Art name="raid" size={34} />
          <span>
            Back to match #{current.id}
            <small>
              {formatName(current.format)}, {lengthName(current.length)}, {statusText[current.status]}
            </small>
          </span>
        </button>
      )}
      {error && <p className="error banner">{error}</p>}

      {sheet && <div className="sheet-backdrop" onClick={() => setSheet(null)} />}
      <section className={`sheet ${sheet ? "open" : ""}`} aria-hidden={!sheet} aria-label={sheet ? titles[sheet] : undefined}>
        {sheet && (
          <>
            <div className="sheet-head">
              <b>{titles[sheet]}</b>
              <button className="btn small" onClick={() => setSheet(null)} aria-label="Close">
                ✕
              </button>
            </div>

            {sheet === "create" && (
              <div className="home-sheet">
                <p>
                  Your friend finds it in <b>Join</b>, or you send them its number. Bots can fill the empty seats while you wait.
                </p>
                <div className="arow">
                  <Art name={raceArt[race]} size={40} />
                  <span className="arow-text">
                    <b>
                      {format === Format.Duel ? "1 vs 1" : "2 vs 2"}, {lengthName(length)}
                    </b>
                    <small>As {r.name}, as picked on this page. Nobody sees your race before the match is full.</small>
                  </span>
                </div>
                <button
                  className="btn primary big"
                  disabled={busy || lock > 0}
                  onClick={() =>
                    run(async () => {
                      const id = await client.createMatch(format, length, race);
                      setSheet(null);
                      return id;
                    }, onOpen)
                  }
                >
                  Create match
                </button>
              </div>
            )}

            {sheet === "join" && (
              <div className="arows">
                {open === null && <p className="hint">Loading…</p>}
                {open?.length === 0 && <p className="hint">No open match right now. Create one, or play vs bots.</p>}
                {open?.map((m) => (
                  <div key={m.id} className="arow">
                    <Art name={m.format === Format.Teams ? "rats" : "raid"} size={40} />
                    <span className="arow-text">
                      <b>Match #{m.id}</b>
                      <small>
                        {formatName(m.format)}, {lengthName(m.length)}, {m.seats - m.taken} {m.seats - m.taken === 1 ? "seat" : "seats"} left, closes in{" "}
                        {seconds(m.lobbyDeadline - now)}
                      </small>
                    </span>
                    <span className="arow-buttons">
                      <button
                        className="buy"
                        disabled={busy || lock > 0}
                        onClick={() =>
                          run(async () => {
                            await client.joinMatch(m.id, race);
                            setSheet(null);
                            return m.id;
                          }, onOpen)
                        }
                      >
                        {lock ? `🔒 ${short}: level ${lock}` : `Join as ${short}`}
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            )}

            {sheet === "mine" && (
              <div className="arows">
                {mine?.length === 0 && <p className="hint">No match yet: play vs bots for your first.</p>}
                {[...(mine ?? [])]
                  .sort((a, b) => b.id - a.id)
                  .map((m) => (
                    <div key={m.id} className="arow">
                      <Art name={unfinished(m) ? "raid" : "gem"} size={40} />
                      <span className="arow-text">
                        <b>Match #{m.id}</b>
                        <small>
                          {formatName(m.format)}, {lengthName(m.length)}, {statusText[m.status]}
                        </small>
                      </span>
                      <span className="arow-buttons">
                        <button
                          className="buy"
                          onClick={() => {
                            setSheet(null);
                            onOpen(m.id);
                          }}
                        >
                          Open
                        </button>
                      </span>
                    </div>
                  ))}
              </div>
            )}

            {sheet === "ranking" && (
              <div className="home-sheet">
                <RankingBoardView session={session} onSignIn={session.account ? undefined : onSignIn} onPlayer={onPlayer} />
              </div>
            )}

            {sheet === "help" && (
              <div className="home-sheet">
                <ol className="home-steps">
                  <li>
                    In a match, <b>tap the crystal</b> to mine gems by hand.
                  </li>
                  <li>
                    <b>Build</b>: buildings mine gems for you every second.
                  </li>
                  <li>
                    <b>Hire up to 3 heroes</b>: each one helps all the time, and has a power you fire.
                  </li>
                  <li>
                    <b>Attack</b> with rats, raids and cave-ins; when they attack you, tap the intruders in your mine to chase them. In 2 vs 2, send gems to your teammate.
                  </li>
                  <li>
                    When time runs out, <b>the player holding the most gems wins</b>. Spent gems do not count.
                  </li>
                </ol>
                <p className="hint">Your race stays secret until the match is full. Every action has a “?” that tells what it does.</p>
              </div>
            )}
          </>
        )}
      </section>

      <nav className="dock" aria-label="Menu">
        <div className="dock-inner">
          {dock.map((d) => (
            <button
              key={d.key}
              className={sheet === d.key ? "on" : ""}
              aria-expanded={sheet === d.key}
              aria-label={d.count ? `${d.label}, ${d.count} open` : d.label}
              onClick={() => setSheet(sheet === d.key ? null : d.key)}
            >
              <Art name={d.art} size={28} />
              <span>{d.label}</span>
              {d.count ? <b className="ready">{d.count}</b> : null}
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}

/** The wooden sign of the home page: today's three notes, and what is left; it opens the notice board. */
function BoardSign({ view, onClick }: { view: ChallengesView; onClick: () => void }) {
  const done = view.daily.filter((d) => d.n >= d.of).length;
  const chest = view.chest.ready && !view.chest.opened;
  return (
    <button className={`home-board ${chest ? "ready" : ""}`} onClick={onClick}>
      <span className="home-board-notes" aria-hidden="true">
        {view.daily.map((d) => (
          <span key={d.id} className={d.n >= d.of ? "done" : ""}>
            <Art name={d.art as ArtName} size={24} />
          </span>
        ))}
      </span>
      <span className="home-board-text">
        <b>Challenges · {done}/3</b>
        <small>{chest ? "The chest is ready to open!" : done === 3 ? "All done today" : `${view.streak.days > 0 ? `${view.streak.days} days in a row · ` : ""}tap to see them`}</small>
      </span>
    </button>
  );
}

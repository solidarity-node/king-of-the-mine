import { useEffect, useState } from "react";
import { BotLevel, Format, Length, Race, type ArtName, type CampaignView, type ChallengesView, type FriendView, type PlayerMatch, type QueueStatus, type Status } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";
import { Art } from "./Art.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { TapWarsLogo } from "./Logo.tsx";
import { FriendsSheet, FriendsStrip, InviteBanner, useFriends, type FriendsTab } from "./Friends.tsx";
import { HowToPlay } from "./HowToPlay.tsx";
import { usePending, usePolling, useNow } from "./hooks.ts";
import { formatName, lengthName, races, seconds } from "./names.ts";
import { raceLock, useProfile } from "./Progress.tsx";
import { RankingBoardView } from "./Ranking.tsx";
import type { Session } from "./session.ts";

// The home page: option B of the mockups
// public/mockups/home-v3.html, "the race hall", chosen on 1 December. On top,
// the race to riches: cave creatures race up a slope of gems toward a giant
// crystal (an image made with an image generator, public/art/home-race.webp).
// Then your crew: the four races as cards with their style. Then Play
// (option A of public/mockups/home-play.html, 2 December): three modes as
// tiles, Story, Online and Bots, and below them a panel with only what the
// chosen mode needs (its chapter's levels; the length and the format; the
// bots' level) and its button; 15 minutes is closed while there are few
// players. Then the challenges' sign, and your friends as a thin strip
// (Friends.tsx) that opens their sheet; their invites arrive at the
// top. At the bottom, a short list opens the rest in a sheet: the
// challenges, the ranking, your matches, a match anyone can join, the open
// matches to join, and how to play. No bar of tabs.

type Sheet = "friends" | "create" | "join" | "mine" | "ranking";

const lengths = [Length.Short, Length.Medium];

const statusText: Record<Status, string> = {
  lobby: "waiting for players",
  starting: "about to start",
  running: "running",
  ended: "counting the gems",
  settled: "finished",
  cancelled: "closed",
};

const unfinished = (m: PlayerMatch) => m.status !== "settled" && m.status !== "cancelled";

/** What each length and each bots' level means, under its choice on the home page. */
const lengthHints: Record<number, string> = {
  [Length.Short]: "Quick: attacks pay off early",
  [Length.Medium]: "Time to grow your mines",
  [Length.Long]: "A long war of economies",
};
const botHints: Record<number, string> = {
  [BotLevel.Easy]: "They tap slowly and rarely attack",
  [BotLevel.Normal]: "A fair fight",
  [BotLevel.Hard]: "They play like a strong player",
};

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
  // How to play (option A of public/mockups/home-play.html, 2 December): the story, online against players, or against bots.
  const [mode, setMode] = useState<"story" | "players" | "bots">("players");
  const [sheet, setSheet] = useState<Sheet | null>(null);
  // How to play opens as cards over the whole screen, not as a sheet.
  const [help, setHelp] = useState(false);
  const [friendsTab, setFriendsTab] = useState<FriendsTab>("friends");
  const [error, setError] = useState<string | null>(null);
  const pending = usePending(client.queue);
  const busy = pending.length > 0;
  const now = useNow(1);

  const open = usePolling(() => reader.openMatches(), 3000, [reader]);
  const profile = useProfile(session);
  const mine = usePolling(() => reader.playerMatches(session.playerId), 5000, [reader, session.playerId]);
  // The story's progress, for its button: the stars, and the next level to clear.
  const story = usePolling<CampaignView | null>(() => (onStory ? session.server.campaign() : Promise.resolve(null)), 30_000, [session]);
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

  // Friends: who is where, the requests, and the invites to a match only for friends.
  const friends = useFriends(session);
  const openFriends = (tab: FriendsTab) => {
    setFriendsTab(tab);
    setSheet("friends");
  };
  const inviteFriend = (f: FriendView, f2: Format) =>
    run(async () => {
      const id = await session.server.inviteFriend(f.playerId, f2, length, race);
      setSheet(null);
      return id;
    }, onOpen);
  const invite = friends.view?.invites[0] ?? null;

  const playVsBots = () =>
    run(async () => {
      const id = await client.createMatch(format, length, race);
      await session.server.fillWithBots(id, level);
      return id;
    }, onOpen);

  const r = races.find((x) => x.race === race) ?? races[0]!;
  const short = r.name.split(" ")[0];
  const lock = raceLock(profile, race);
  const choice = `${formatName(format)}, ${lengthName(length)}, as ${r.name}`;

  const stars = story ? story.best.reduce((a, b) => a + b, 0) : 0;
  const next = story ? (story.levels.find((_, i) => (story.best[i] ?? 0) === 0) ?? null) : null;
  const storyLine = !story ? "The descent into the mine" : next ? `Level ${next.n} · ${next.name} · ★ ${stars}/${story.levels.length * 3}` : `Every level cleared · ★ ${stars}/${story.levels.length * 3}`;
  const bots = mode === "bots";
  // Ranked: signed in, at the ranked level the server gives; a match with bots never is.
  const rankedNow = !!session.account && !!profile && profile.level >= profile.rankedLevel;
  const chapter = next && story ? story.levels.filter((l) => l.chapter === next.chapter) : [];

  /** The rows of the list at the bottom: each opens its sheet. */
  const more: Array<{ key: Sheet | "help"; label: string; art: ArtName; note: string }> = [
    { key: "ranking", label: "Ranking", art: "crystal-forge", note: "The three boards" },
    { key: "mine", label: "My matches", art: "strongbox", note: current ? `#${current.id} is ${statusText[current.status]}` : `${mine?.length ?? 0} played` },
    { key: "create", label: "Create a match", art: "prospector", note: "Anyone can join" },
    { key: "join", label: "Join a match", art: "raid", note: open?.length ? `${open.length} open now` : "None open now" },
    { key: "help", label: "How to play", art: "gem", note: "In one minute" },
  ];
  const titles: Record<Sheet, string> = {
    friends: "Friends",
    create: "A match anyone can join",
    join: "Open matches",
    mine: "Your matches",
    ranking: "Ranking",
  };

  return (
    <div className="home cave">
      <CaveScene />

      {/* The race to riches: an illustration made with an image generator, chosen by the developer on 1 December,
          from edge to edge, with the name of the game on it, at the bottom where it hides the fewest creatures. */}
      <div className="home-hero">
        <img src="/art/home-race.webp" width={1376} height={768} alt="Cave creatures race up a slope of gems toward a giant crystal" decoding="async" />
        <h1 className="home-logo">
          <TapWarsLogo />
        </h1>
      </div>

      {invite && (
        <InviteBanner
          invite={invite}
          now={now}
          busy={busy || lock > 0}
          onJoin={() =>
            run(async () => {
              await client.joinMatch(invite.matchId, race);
              return invite.matchId;
            }, onOpen)
          }
          onDecline={() => run(async () => friends.setView(await session.server.declineInvite(invite.matchId)))}
        />
      )}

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

      <h2 className="home-title">Your crew</h2>
      <div className="home-crew" role="radiogroup" aria-label="Your race">
        {races.map((x) => {
          const locked = raceLock(profile, x.race);
          return (
            <button key={x.race} role="radio" aria-checked={race === x.race} className={race === x.race ? "on" : ""} onClick={() => setRace(x.race)}>
              <RaceArt race={x.race} size={52} />
              <span>{locked ? `🔒 Lv ${locked}` : x.style}</span>
            </button>
          );
        })}
      </div>
      <div className="home-who" aria-live="polite">
        <b>
          {r.name} <span className="home-style">{r.style}</span>
        </b>
        <small>{lock ? `Unlocks at level ${lock}: play matches to gain experience.` : r.perks}</small>
      </div>

      <h2 className="home-title">Play</h2>
      <div className="home-modes" role="radiogroup" aria-label="How to play">
        {onStory && (
          <button role="radio" aria-checked={mode === "story"} className={`home-mode-tile mode-story ${mode === "story" ? "on" : ""}`} onClick={() => setMode("story")}>
            <span className="home-mode-art">
              <Art name="mine-shaft" size={46} />
            </span>
            <b>Story</b>
            <small>{story ? `${next ? `Level ${next.n} · ` : ""}★ ${stars}/${story.levels.length * 3}` : "The descent"}</small>
          </button>
        )}
        <button role="radio" aria-checked={mode === "players"} className={`home-mode-tile mode-online ${mode === "players" ? "on" : ""}`} onClick={() => setMode("players")}>
          <span className="home-mode-art">
            <RaceArt race={race} size={42} />
            <RaceArt race={(race + 1) % races.length} size={42} />
          </span>
          <b>Online</b>
          <small>Vs players</small>
        </button>
        <button role="radio" aria-checked={mode === "bots"} className={`home-mode-tile mode-bots ${mode === "bots" ? "on" : ""}`} onClick={() => setMode("bots")}>
          <span className="home-mode-art">
            <Art name="hero-engineer" size={46} />
          </span>
          <b>Bots</b>
          <small>Practice</small>
        </button>
      </div>

      {mode === "story" && onStory ? (
        <section className="home-play" aria-label="Story">
          <div className="home-play-head">
            <b>{next && story ? `${story.chapters[next.chapter - 1] ?? "Story"} · level ${next.n}` : "The descent into the mine"}</b>
            {story && <span className="home-badge">★ {stars}/{story.levels.length * 3}</span>}
          </div>
          {chapter.length > 0 && (
            <div className="home-map" aria-hidden="true">
              {chapter.map((l, i) => (
                <span key={l.n} className="home-map-step">
                  {i > 0 && <i />}
                  <span className={l.n === next?.n ? "here" : (story?.best[l.n - 1] ?? 0) > 0 ? "done" : ""}>{l.n}</span>
                </span>
              ))}
            </div>
          )}
          <button className="home-go gold" disabled={lock > 0} onClick={() => onStory(race)}>
            <span>
              <b>{lock ? `Unlocks at level ${lock}` : next ? next.name : "Every level cleared"}</b>
              <small>{next ? next.line : storyLine}</small>
            </span>
            <span className="home-go-arrow" aria-hidden="true">
              ›
            </span>
          </button>
        </section>
      ) : (
        <section className="home-play" aria-label={bots ? "Vs bots" : "Online"}>
          <div className="home-play-head">
            <b>{bots ? "Vs bots" : "Vs players"}</b>
            {bots ? (
              <span className="home-badge">Practice · unranked</span>
            ) : profile ? (
              <span className={`home-badge ${rankedNow ? "ranked" : ""}`}>
                {rankedNow ? "● Ranked" : session.account ? `Unranked until level ${profile.rankedLevel}` : `Unranked · sign in, ranked from level ${profile.rankedLevel}`}
              </span>
            ) : null}
          </div>
          {bots && (
            <div className="home-field">
              <span className="home-field-label">Bots</span>
              <div className="home-seg" role="radiogroup" aria-label="How well the bots play">
                {[BotLevel.Easy, BotLevel.Normal, BotLevel.Hard].map((l) => (
                  <button key={l} role="radio" aria-checked={level === l} className={level === l ? "on" : ""} onClick={() => setLevel(l)}>
                    {["Easy", "Normal", "Hard"][l]}
                  </button>
                ))}
              </div>
              <small className="home-field-hint">{botHints[level]}</small>
            </div>
          )}
          <div className="home-seg-row">
            <div className="home-field">
              <span className="home-field-label">Length</span>
              <div className="home-seg" role="radiogroup" aria-label="Length">
                {lengths.map((l) => (
                  <button key={l} role="radio" aria-checked={length === l} className={length === l ? "on" : ""} onClick={() => setLength(l)}>
                    {lengthName(l)}
                  </button>
                ))}
              </div>
              <small className="home-field-hint">{lengthHints[length]}</small>
            </div>
            <div className="home-field">
              <span className="home-field-label">Players</span>
              <div className="home-seg" role="radiogroup" aria-label="Players">
                {[Format.Duel, Format.Teams].map((f) => (
                  <button key={f} role="radio" aria-checked={format === f} className={format === f ? "on" : ""} onClick={() => setFormat(f)}>
                    {f === Format.Duel ? "1 vs 1" : "2 vs 2"}
                  </button>
                ))}
              </div>
              <small className="home-field-hint">{format === Format.Duel ? (bots ? "You against one bot" : "You against one player") : bots ? "You and a bot against two bots" : "With a teammate: your gems add up"}</small>
            </div>
          </div>
          {finding && !bots ? (
            <div className="home-finding" aria-live="polite">
              <b>Looking for a player… {seconds(Math.max(0, now - finding.since))}</b>
              <small>
                {finding.botsAt > now ? `Bots fill the empty seats in ${seconds(finding.botsAt - now)}.` : "Bots are taking the empty seats."} Ranked players meet each other
                first.
              </small>
              <button className="btn ghost small" onClick={stopFinding}>
                Cancel
              </button>
            </div>
          ) : (
            <button className="home-go gold" disabled={busy || lock > 0} onClick={bots ? playVsBots : findPlayer} aria-label={`${bots ? "Play vs bots" : "Find a player"}: ${choice}`}>
              <span>
                <b>{lock ? `Unlocks at level ${lock}` : busy ? (bots ? "Finding bots…" : "Joining the queue…") : bots ? "Play vs bots" : "Find a player"}</b>
                <small>{bots ? "Starts at once" : "Bots fill the empty seats after a while"}</small>
              </span>
              <span className="home-go-arrow" aria-hidden="true">
                ›
              </span>
            </button>
          )}
        </section>
      )}

      {challenges && onChallenges && <BoardSign view={challenges} onClick={onChallenges} />}

      <FriendsStrip view={friends.view} now={now} onSheet={openFriends} onSignIn={session.account ? undefined : onSignIn} />

      <nav className="home-more" aria-label="More">
        {more.map((m) => (
          <button key={m.key} aria-expanded={m.key === "help" ? help : sheet === m.key} onClick={() => (m.key === "help" ? setHelp(true) : setSheet(m.key))}>
            <Art name={m.art} size={28} />
            <span>{m.label}</span>
            <small>{m.note}</small>
          </button>
        ))}
      </nav>
      {error && <p className="error banner">{error}</p>}

      {help && (
        <HowToPlay
          session={session}
          onClose={() => setHelp(false)}
          onPlay={() => {
            // The last card: a match against bots at once, as the race picked here; with that race still locked, the home page shows its bots' button.
            setHelp(false);
            setMode("bots");
            if (!lock && !busy) void playVsBots();
          }}
        />
      )}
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

            {sheet === "friends" && (
              <FriendsSheet
                session={session}
                view={friends.view}
                onView={friends.setView}
                tab={friendsTab}
                onTab={setFriendsTab}
                now={now}
                busy={busy || lock > 0}
                onInvite={inviteFriend}
                onWatch={(id) => {
                  setSheet(null);
                  onOpen(id);
                }}
                onCard={(id) => {
                  setSheet(null);
                  onPlayer?.(id);
                }}
              />
            )}

            {sheet === "create" && (
              <div className="home-sheet">
                <p>
                  Anyone finds it in <b>Join</b>, or you send its number. To play with a friend only, invite them from <b>Friends</b>. Bots can fill the empty seats while you wait.
                </p>
                <div className="arow">
                  <RaceArt race={race} size={40} />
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

          </>
        )}
      </section>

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
        <small>{chest ? "The chest is ready to open!" : done === 3 ? "All done today" : `${view.streak.days > 0 ? `${view.streak.days} ${view.streak.days === 1 ? "day" : "days"} in a row · ` : ""}tap to see them`}</small>
      </span>
    </button>
  );
}

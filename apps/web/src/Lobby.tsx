import { useEffect, useState } from "react";
import { BotLevel, Format, Length, Race, type ArtName, type CampaignView, type ChallengesView, type FriendView, type PlayerMatch, type QueueStatus, type Status } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";
import { Art } from "./Art.tsx";
import { CaveScene } from "./CaveScene.tsx";
import { FriendsPanel, FriendsSheet, InviteBanner, useFriends, type FriendsTab } from "./Friends.tsx";
import { usePending, usePolling, useNow } from "./hooks.ts";
import { formatName, lengthName, races, seconds } from "./names.ts";
import { raceLock, useProfile } from "./Progress.tsx";
import { RankingBoardView } from "./Ranking.tsx";
import type { Session } from "./session.ts";

// The home page: option B of the mockups
// public/mockups/home-v3.html, "the race hall", chosen on 1 December. On top,
// the race to riches: cave creatures race up a slope of gems toward a giant
// crystal (an image made with an image generator, public/art/home-race.webp).
// Then your crew: the four races as cards with their style. Then the two
// ways to play: Online (against players or bots, 4 or 8 minutes, 1 vs 1 or
// 2 vs 2; 15 minutes is closed while there are few players), and the
// Story, which opens its map. Between them, your friends (Friends.tsx), whom you invite to a match only for you; their invites arrive at
// the top. At the bottom, a short list opens the rest in a sheet: the
// challenges, the ranking, your matches, a match anyone can join, the open
// matches to join, and how to play. No bar of tabs.

type Sheet = "friends" | "create" | "join" | "mine" | "ranking" | "help";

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
  const [against, setAgainst] = useState<"players" | "bots">("players");
  const [sheet, setSheet] = useState<Sheet | null>(null);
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
  const answerFriend = (f: FriendView, accept: boolean) =>
    run(async () => friends.setView(await (accept ? session.server.acceptFriend(f.playerId) : session.server.dropFriend(f.playerId))));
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
  const bots = against === "bots";

  /** The rows of the list at the bottom: each opens its sheet. */
  const more: Array<{ key: Sheet; label: string; art: ArtName; note: string }> = [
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
    help: "How to play",
  };

  return (
    <div className="home cave">
      <CaveScene />
      <h1 className="hidden-title">Clicker Wars</h1>

      {/* The race to riches: an illustration made with an image generator, chosen by the developer on 1 December. */}
      <div className="home-hero">
        <img src="/art/home-race.webp" width={1376} height={768} alt="Cave creatures race up a slope of gems toward a giant crystal" decoding="async" />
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

      <section className="home-mode online" aria-label="Online">
        <div className="home-mode-head">
          <h2>Online</h2>
          <small>Signed in at level 5: ranked</small>
        </div>
        <div className="home-chips" role="radiogroup" aria-label="Against">
          {(["players", "bots"] as const).map((a) => (
            <button key={a} role="radio" aria-checked={against === a} className={against === a ? "on" : ""} onClick={() => setAgainst(a)}>
              {a === "players" ? "Vs players" : "Vs bots"}
            </button>
          ))}
        </div>
        <div className="home-chips">
          <span role="radiogroup" aria-label="Length">
            {lengths.map((l) => (
              <button key={l} role="radio" aria-checked={length === l} className={length === l ? "on" : ""} onClick={() => setLength(l)}>
                {lengthName(l)}
              </button>
            ))}
          </span>
          <span role="radiogroup" aria-label="Format">
            {[Format.Duel, Format.Teams].map((f) => (
              <button key={f} role="radio" aria-checked={format === f} className={format === f ? "on" : ""} onClick={() => setFormat(f)}>
                {f === Format.Duel ? "1 vs 1" : "2 vs 2"}
              </button>
            ))}
          </span>
        </div>
        {bots && (
          <div className="home-chips" role="radiogroup" aria-label="How well the bots play">
            {[BotLevel.Easy, BotLevel.Normal, BotLevel.Hard].map((l) => (
              <button key={l} role="radio" aria-checked={level === l} className={level === l ? "on" : ""} onClick={() => setLevel(l)}>
                {["Easy", "Normal", "Hard"][l]} bots
              </button>
            ))}
          </div>
        )}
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

      <FriendsPanel
        view={friends.view}
        now={now}
        busy={busy || lock > 0}
        onSheet={openFriends}
        onInvite={inviteFriend}
        onAnswer={answerFriend}
        onWatch={onOpen}
        onCard={(id) => onPlayer?.(id)}
        onSignIn={session.account ? undefined : onSignIn}
      />

      {onStory && (
        <button className="home-go mint home-story-go" disabled={lock > 0} onClick={() => onStory(race)}>
          <span>
            <b>Story</b>
            <small>{storyLine}</small>
          </span>
          <span className="home-go-arrow" aria-hidden="true">
            ›
          </span>
        </button>
      )}

      {challenges && onChallenges && <BoardSign view={challenges} onClick={onChallenges} />}

      <nav className="home-more" aria-label="More">
        {more.map((m) => (
          <button key={m.key} aria-expanded={sheet === m.key} onClick={() => setSheet(m.key)}>
            <Art name={m.art} size={28} />
            <span>{m.label}</span>
            <small>{m.note}</small>
          </button>
        ))}
      </nav>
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

import { useState } from "react";
import {
  BotLevel,
  Format,
  Length,
  Race,
  messageOf,
  type ArtName,
  type CampaignView,
  type ChallengesView,
  type FriendView,
} from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { CaveScene } from "../ui/CaveScene.tsx";
import { TitleLogo } from "../ui/Logo.tsx";
import { usePending, usePolling, useNow } from "../lib/hooks.ts";
import { formatName, lengthName, races } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";
import { raceLock, useProfile } from "../profile/Progress.tsx";
import { BoardSign } from "./BoardSign.tsx";
import { CrewPicker } from "./CrewPicker.tsx";
import { FriendsStrip, InviteBanner, useFriends, type FriendsTab } from "./Friends.tsx";
import { FriendsSheet } from "./FriendsSheet.tsx";
import { HowToPlay } from "./HowToPlay.tsx";
import { statusText, storyProgress, unfinished } from "./lobbyText.ts";
import { MatchPanel } from "./MatchPanel.tsx";
import { CreateMatchSheet, MyMatchesSheet, OpenMatchesSheet } from "./MatchSheets.tsx";
import { PlayModes, type PlayMode } from "./PlayModes.tsx";
import { RankingBoardView } from "./Ranking.tsx";
import { StoryPanel } from "./StoryPanel.tsx";
import { useFindPlayer } from "./useFindPlayer.ts";

// The home page. On top, the race to riches: cave
// creatures race up a slope of gems toward a giant crystal (an image made
// with an image generator, public/art/home-race.webp). Then your crew: the
// four races as cards with their style. Then Play: three modes as tiles,
// Story, Online and Bots, and below them a panel with only what the chosen
// mode needs (its chapter's levels; the length and the format; the bots'
// level) and its button; 15 minutes is closed while there are few players.
// Then the challenges' sign, and your friends as a thin strip
// (Friends.tsx) that opens their sheet (FriendsSheet.tsx); their
// invites arrive at the top. At the bottom, a short list opens the rest in a
// sheet: the ranking, your matches, a match anyone can join, the open
// matches to join, and how to play.

type Sheet = "friends" | "create" | "join" | "mine" | "ranking";

const sheetTitles: Record<Sheet, string> = {
  friends: "Friends",
  create: "A match anyone can join",
  join: "Open matches",
  mine: "Your matches",
  ranking: "Ranking",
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
  const [mode, setMode] = useState<PlayMode>("players");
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
  const story = usePolling<CampaignView | null>(
    () => (onStory ? session.server.campaign() : Promise.resolve(null)),
    30_000,
    [session],
  );
  // The newest match still going on, to get back to it.
  const current = [...(mine ?? [])].filter(unfinished).sort((a, b) => b.id - a.id)[0] ?? null;

  /** Runs a request, shows its error, and opens the match it returns, if any. */
  const run = async (action: () => Promise<unknown>, then?: (id: number) => void) => {
    setError(null);
    try {
      const result = await action();
      if (typeof result === "number" && then) then(result);
    } catch (e) {
      setError(messageOf(e));
    }
  };
  const { finding, findPlayer, stopFinding } = useFindPlayer({ session, onOpen, run });

  // Friends: who is where, the requests, and the invites to a match only for friends.
  const friends = useFriends(session);
  const openFriends = (tab: FriendsTab) => {
    setFriendsTab(tab);
    setSheet("friends");
  };
  const inviteFriend = (friend: FriendView, inviteFormat: Format) =>
    run(async () => {
      const id = await session.server.inviteFriend(friend.playerId, inviteFormat, length, race);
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

  const picked = races.find((entry) => entry.race === race) ?? races[0]!;
  const short = picked.name.split(" ")[0];
  const lock = raceLock(profile, race);
  const choice = `${formatName(format)}, ${lengthName(length)}, as ${picked.name}`;

  const progress = story ? storyProgress(story) : null;
  const bots = mode === "bots";
  // Ranked: signed in, at the ranked level the server gives; a match with bots never is.
  const rankedNow = !!session.account && !!profile && profile.level >= profile.rankedLevel;
  let storyNote: string | null = null;
  if (onStory)
    storyNote = progress
      ? `${progress.next ? `Level ${progress.next.n} · ` : ""}★ ${progress.stars}/${progress.of}`
      : "The descent";

  /** The rows of the list at the bottom: each opens its sheet. */
  const more: Array<{ key: Sheet | "help"; label: string; art: ArtName; note: string }> = [
    { key: "ranking", label: "Ranking", art: "crystal-forge", note: "The three boards" },
    {
      key: "mine",
      label: "My matches",
      art: "strongbox",
      note: current ? `#${current.id} is ${statusText[current.status]}` : `${mine?.length ?? 0} played`,
    },
    { key: "create", label: "Create a match", art: "prospector", note: "Anyone can join" },
    {
      key: "join",
      label: "Join a match",
      art: "raid",
      note: open?.length ? `${open.length} open now` : "None open now",
    },
    { key: "help", label: "How to play", art: "gem", note: "In one minute" },
  ];
  /** Closes the sheet and opens a match. */
  const openFromSheet = (id: number) => {
    setSheet(null);
    onOpen(id);
  };

  return (
    <div className="home cave">
      <CaveScene />

      {/* The race to riches, from edge to edge, with the name of the game on it,
          at the bottom where it hides the fewest creatures. */}
      <div className="home-hero">
        <img
          src="/art/home-race.webp"
          width={1376}
          height={768}
          alt="Cave creatures race up a slope of gems toward a giant crystal"
          decoding="async"
        />
        <h1 className="home-logo">
          <TitleLogo />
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
        <button type="button" className="home-resume" onClick={() => onOpen(current.id)}>
          <Art name="raid" size={34} />
          <span>
            Back to match #{current.id}
            <small>
              {formatName(current.format)}, {lengthName(current.length)}, {statusText[current.status]}
            </small>
          </span>
        </button>
      )}

      <CrewPicker race={race} profile={profile} onRace={setRace} />

      <h2 className="home-title">Play</h2>
      <PlayModes mode={mode} onMode={setMode} race={race} storyNote={storyNote} />

      {mode === "story" && onStory ? (
        <StoryPanel story={story} progress={progress} lock={lock} onStory={() => onStory(race)} />
      ) : (
        <MatchPanel
          bots={bots}
          profile={profile}
          rankedNow={rankedNow}
          signedIn={!!session.account}
          level={level}
          onLevel={setLevel}
          length={length}
          onLength={setLength}
          format={format}
          onFormat={setFormat}
          finding={finding}
          now={now}
          busy={busy}
          lock={lock}
          choice={choice}
          onPlay={bots ? playVsBots : () => findPlayer(format, length, race)}
          onStopFinding={stopFinding}
        />
      )}

      {challenges && onChallenges && <BoardSign view={challenges} onClick={onChallenges} />}

      <FriendsStrip
        view={friends.view}
        now={now}
        onSheet={openFriends}
        onSignIn={session.account ? undefined : onSignIn}
      />

      <nav className="home-more" aria-label="More">
        {more.map((item) => (
          <button
            type="button"
            key={item.key}
            aria-expanded={item.key === "help" ? help : sheet === item.key}
            onClick={() => (item.key === "help" ? setHelp(true) : setSheet(item.key))}
          >
            <Art name={item.art} size={28} />
            <span>{item.label}</span>
            <small>{item.note}</small>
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
      <section
        className={`sheet ${sheet ? "open" : ""}`}
        aria-hidden={!sheet}
        aria-label={sheet ? sheetTitles[sheet] : undefined}
      >
        {sheet && (
          <>
            <div className="sheet-head">
              <b>{sheetTitles[sheet]}</b>
              <button type="button" className="btn small" onClick={() => setSheet(null)} aria-label="Close">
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
                onWatch={openFromSheet}
                onCard={(id) => {
                  setSheet(null);
                  onPlayer?.(id);
                }}
              />
            )}

            {sheet === "create" && (
              <CreateMatchSheet
                race={race}
                raceName={picked.name}
                format={format}
                length={length}
                disabled={busy || lock > 0}
                onCreate={() =>
                  run(async () => {
                    const id = await client.createMatch(format, length, race);
                    setSheet(null);
                    return id;
                  }, onOpen)
                }
              />
            )}

            {sheet === "join" && (
              <OpenMatchesSheet
                matches={open}
                now={now}
                disabled={busy || lock > 0}
                joinLabel={lock ? `🔒 ${short}: level ${lock}` : `Join as ${short}`}
                onJoin={(id) =>
                  run(async () => {
                    await client.joinMatch(id, race);
                    setSheet(null);
                    return id;
                  }, onOpen)
                }
              />
            )}

            {sheet === "mine" && <MyMatchesSheet matches={mine} onOpen={openFromSheet} />}

            {sheet === "ranking" && (
              <div className="home-sheet">
                <RankingBoardView
                  session={session}
                  onSignIn={session.account ? undefined : onSignIn}
                  onPlayer={onPlayer}
                />
              </div>
            )}
          </>
        )}
      </section>
    </div>
  );
}

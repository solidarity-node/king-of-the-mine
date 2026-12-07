import { useState } from "react";
import {
  BotLevel,
  Format,
  Length,
  Race,
  type ChallengesView,
  type FriendView,
  type PlayerMatch,
} from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { CaveScene } from "../ui/CaveScene.tsx";
import { TitleLogo } from "../ui/Logo.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import { usePending, useNow } from "../lib/hooks.ts";
import { formatName, lengthName, races } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";
import { raceLock } from "../profile/useProfile.ts";
import { perksOf, useHelpFacts } from "../lib/useHelpFacts.ts";
import { BoardSign } from "./BoardSign.tsx";
import { CrewPicker } from "./CrewPicker.tsx";
import { FriendsStrip, InviteBanner, useFriends, type FriendsTab } from "./Friends.tsx";
import { FriendsSheet } from "./FriendsSheet.tsx";
import { HomeMore, moreItems, sheetTitles, type HomeSheet } from "./HomeMore.tsx";
import { HowToPlay } from "./HowToPlay.tsx";
import { statusText } from "./homeText.ts";
import { MatchPanel, type MatchPicks } from "./MatchPanel.tsx";
import { CreateMatchSheet, MyMatchesSheet, OpenMatchesSheet } from "./MatchSheets.tsx";
import { PlayModes, type PlayMode } from "./PlayModes.tsx";
import { RankingBoardView } from "./Ranking.tsx";
import { StoryPanel } from "./StoryPanel.tsx";
import { useFindPlayer } from "./useFindPlayer.ts";
import { useHomeData } from "./useHomeData.ts";
import { useRequest } from "./useRequest.ts";

// The home page. On top, the race to riches: cave
// creatures race up a slope of gems toward a giant crystal (an image made
// with an image generator, public/art/home-race.webp). Then your crew: the
// four races as cards with their style. Then Play: three modes as tiles,
// Story, Online and Bots, and below them a panel with only what the chosen
// mode needs (its chapter's levels; the length and the format; the bots'
// level) and its button; the lengths offered are the server's. Then
// the challenges' sign, and your friends as a thin strip (Friends.tsx) that
// opens their sheet (FriendsSheet.tsx); their invites arrive at
// the top. At the bottom, a short list (HomeMore.tsx) opens the rest in a
// sheet: the ranking, your matches, a match anyone can join, the open
// matches to join, and how to play. What it reads lives in useHomeData.ts.

export function Home({
  session,
  onOpen,
  onWatch,
  onSignIn,
  onPlayer,
  challenges,
  onChallenges,
  onStory,
}: {
  session: Session;
  onOpen: (id: number) => void;
  /** Opens a friend's match to watch it from their side. */
  onWatch: (matchId: number, playerId: number) => void;
  onSignIn?: () => void;
  /** Opens the card of a player of the chain, from the ranking. */
  onPlayer?: (playerId: number) => void;
  /** Today's challenges, on the wooden sign that opens the notice board. */
  challenges?: ChallengesView | null;
  onChallenges?: () => void;
  /** Opens the story map, to play its levels as the race picked here. */
  onStory?: (race: Race) => void;
}) {
  const { client } = session;
  const facts = useHelpFacts(session.server);
  const { openMatches, myMatches, current, profile, story, progress } = useHomeData(session, !!onStory);
  const [picks, setPicks] = useState<MatchPicks>({ level: BotLevel.Normal, length: Length.Short, format: Format.Duel });
  const { level, length, format } = picks;
  const [race, setRace] = useState(Race.Gnome);
  const [mode, setMode] = useState<PlayMode>("players");
  const [sheet, setSheet] = useState<HomeSheet | null>(null);
  // How to play opens as cards over the whole screen, not as a sheet.
  const [helpOpen, setHelpOpen] = useState(false);
  const [friendsTab, setFriendsTab] = useState<FriendsTab>("friends");
  const { error, run } = useRequest();
  const pending = usePending(client.queue);
  const busy = pending.length > 0;
  const now = useNow(1);
  const { finding, findPlayer, stopFinding } = useFindPlayer({ session, onOpen, run });

  // Friends: who is where, the requests, and the invites to a match only for friends.
  const friends = useFriends(session);
  const invite = friends.view?.invites[0] ?? null;
  const openFriends = (tab: FriendsTab) => {
    setFriendsTab(tab);
    setSheet("friends");
  };

  const playVsBots = () =>
    run(async () => {
      const id = await client.createMatch(format, length, race);
      await session.server.fillWithBots(id, level);
      return id;
    }, onOpen);

  const picked = races.find((entry) => entry.race === race) ?? races[0]!;
  const lock = raceLock(profile, race);
  const choice = `${formatName(format)}, ${lengthName(length, facts?.seconds)}, as ${picked.name}`;
  // Ranked: signed in, at the ranked level the server gives; a match with bots never is.
  const rankedNow = !!session.account && !!profile && profile.level >= profile.rankedLevel;
  let storyNote: string | null = null;
  if (onStory)
    storyNote = progress
      ? `${progress.next ? `Level ${progress.next.n} · ` : ""}★ ${progress.stars}/${progress.of}`
      : "The descent";

  return (
    <div className="home cave">
      <CaveScene />
      <HomeHero />

      {invite && (
        <InviteBanner
          invite={invite}
          lengthSeconds={facts?.seconds}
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

      {current && <ResumeMatch match={current} lengthSeconds={facts?.seconds} onOpen={onOpen} />}

      <CrewPicker race={race} profile={profile} perks={perksOf(facts, race)} onRace={setRace} />

      <h2 className="home-title">Play</h2>
      <PlayModes mode={mode} onMode={setMode} race={race} storyNote={storyNote} />

      {mode === "story" && onStory ? (
        <StoryPanel story={story} progress={progress} lock={lock} onStory={() => onStory(race)} />
      ) : (
        <MatchPanel
          bots={mode === "bots"}
          profile={profile}
          rankedNow={rankedNow}
          signedIn={!!session.account}
          picks={picks}
          onPick={(change) => setPicks({ ...picks, ...change })}
          lengths={facts?.offered ?? [length]}
          lengthSeconds={facts?.seconds}
          finding={finding}
          now={now}
          busy={busy}
          lock={lock}
          choice={choice}
          onPlay={mode === "bots" ? playVsBots : () => findPlayer(format, length, race)}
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

      <HomeMore
        items={moreItems(current, myMatches, openMatches)}
        sheet={sheet}
        helpOpen={helpOpen}
        onSheet={setSheet}
        onHelp={() => setHelpOpen(true)}
      />
      {error && <p className="error banner">{error}</p>}

      {helpOpen && (
        <HowToPlay
          session={session}
          onClose={() => setHelpOpen(false)}
          onPlay={() => {
            // The last card: a match against bots at once, as the race picked here; with that race still locked, the home page shows its bots' button.
            setHelpOpen(false);
            setMode("bots");
            if (!lock && !busy) void playVsBots();
          }}
        />
      )}
      <Sheet
        open={!!sheet}
        title={sheet ? sheetTitles[sheet] : ""}
        label={sheet ? sheetTitles[sheet] : undefined}
        onClose={() => setSheet(null)}
      >
        {sheet === "friends" && (
          <FriendsSheet
            session={session}
            view={friends.view}
            onView={friends.setView}
            tab={friendsTab}
            onTab={setFriendsTab}
            now={now}
            busy={busy || lock > 0}
            onInvite={(friend: FriendView, inviteFormat: Format) =>
              run(async () => {
                const id = await session.server.inviteFriend(friend.playerId, inviteFormat, length, race);
                setSheet(null);
                return id;
              }, onOpen)
            }
            onWatch={(matchId, playerId) => {
              setSheet(null);
              onWatch(matchId, playerId);
            }}
            onCard={(playerId) => {
              setSheet(null);
              onPlayer?.(playerId);
            }}
          />
        )}

        {sheet === "create" && (
          <CreateMatchSheet
            race={race}
            raceName={picked.name}
            format={format}
            length={length}
            lengthSeconds={facts?.seconds}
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
            matches={openMatches}
            lengthSeconds={facts?.seconds}
            now={now}
            disabled={busy || lock > 0}
            joinLabel={
              lock ? `🔒 ${shortRaceName(picked.name)}: level ${lock}` : `Join as ${shortRaceName(picked.name)}`
            }
            onJoin={(id) =>
              run(async () => {
                await client.joinMatch(id, race);
                setSheet(null);
                return id;
              }, onOpen)
            }
          />
        )}

        {sheet === "myMatches" && (
          <MyMatchesSheet
            matches={myMatches}
            lengthSeconds={facts?.seconds}
            onOpen={(id) => {
              setSheet(null);
              onOpen(id);
            }}
          />
        )}

        {sheet === "ranking" && (
          <div className="home-sheet">
            <RankingBoardView session={session} onSignIn={session.account ? undefined : onSignIn} onPlayer={onPlayer} />
          </div>
        )}
      </Sheet>
    </div>
  );
}

/** The first word of a race's name, for a short button: "Crystal" of "Crystal Growers". */
const shortRaceName = (name: string) => name.split(" ")[0] ?? name;

/**
 * The race to riches, from edge to edge, with the name of the game on it, at
 * the bottom where it hides the fewest creatures.
 */
function HomeHero() {
  return (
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
  );
}

/** "Back to match #N": the newest of my matches still going on. */
function ResumeMatch({
  match,
  lengthSeconds,
  onOpen,
}: {
  match: PlayerMatch;
  lengthSeconds: readonly number[] | undefined;
  onOpen: (id: number) => void;
}) {
  return (
    <button type="button" className="home-resume" onClick={() => onOpen(match.id)}>
      <Art name="raid" size={34} />
      <span>
        Back to match #{match.id}
        <small>
          {formatName(match.format)}, {lengthName(match.length, lengthSeconds)}, {statusText[match.status]}
        </small>
      </span>
    </button>
  );
}

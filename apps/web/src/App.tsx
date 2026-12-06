import { useEffect, useState } from "react";
import { Race, messageOf, type PlayerCard } from "@kingofthemine/core";
import { AdBreak } from "./shop/AdBreak.tsx";
import { configureAds } from "./lib/ads.ts";
import { avatarIndex } from "./ui/Avatar.tsx";
import { CardScreen } from "./profile/Card.tsx";
import { ChallengesScreen, useChallenges } from "./profile/Challenges.tsx";
import { Header } from "./profile/Header.tsx";
import { ShopScreen } from "./shop/Shop.tsx";
import { Lobby } from "./home/Lobby.tsx";
import { MatchScreen } from "./match/MatchScreen.tsx";
import { StoryScreen } from "./story/Story.tsx";
import { finishEmailSignIn, openSession, welcomed, type Session } from "./lib/session.ts";
import { Welcome } from "./home/Welcome.tsx";

type Phase =
  | { kind: "loading"; text: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; session: Session };

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading", text: "Opening your account…" });
  // The welcome page: shown on the first visit, and opened at the sign-in from the top bar.
  const [welcome, setWelcome] = useState<"none" | "intro" | "signin">(() => (welcomed() ? "none" : "intro"));
  const [signInError, setSignInError] = useState<string | null>(null);
  // The miner's card on screen: the session's own (null), or another player's, by their number on the chain.
  const [cardOf, setCardOf] = useState<{ playerId: number | null } | null>(null);
  const [myCard, setMyCard] = useState<PlayerCard | null>(null);
  // The notice board of the challenges, the shop and the story map.
  const [screen, setScreen] = useState<"challenges" | "shop" | "story" | null>(null);
  /** The race picked on the home page, played in the story levels. */
  const [storyRace, setStoryRace] = useState<Race>(Race.Gnome);
  const [matchId, setMatchId] = useState<number | null>(() => {
    const id = Number(new URLSearchParams(location.search).get("match"));
    return id > 0 ? id : null;
  });

  useEffect(() => {
    void (async () => {
      // A sign-in link: finish it first, then open the session of the account.
      const token = new URLSearchParams(location.search).get("signin");
      if (token) {
        history.replaceState(null, "", location.pathname);
        setPhase({ kind: "loading", text: "Signing you in…" });
        try {
          await finishEmailSignIn(token);
          setWelcome("none");
        } catch (e) {
          setSignInError(messageOf(e));
          setWelcome("signin");
        }
      }
      try {
        setPhase({ kind: "ready", session: await openSession() });
      } catch (e) {
        setPhase({ kind: "error", message: messageOf(e) });
      }
    })();
  }, []);

  const open = (id: number | null) => {
    setMatchId(id);
    history.replaceState(null, "", id ? `?match=${id}` : location.pathname);
  };

  const session = phase.kind === "ready" ? phase.session : null;
  const showWelcome = session !== null && welcome !== "none" && matchId === null;
  const showCard = session !== null && cardOf !== null && !showWelcome && matchId === null;
  const showScreen =
    session !== null && screen !== null && !showWelcome && !showCard && matchId === null ? screen : null;
  /** The home page: none of the other screens is open. */
  const home = session !== null && matchId === null && !showWelcome && !showCard && !showScreen;
  const challenges = useChallenges(session);
  const reloadChallenges = challenges.reload;
  // Read again after each match, and when a screen opens or closes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: `screen` is not read, but a screen that opens or closes reads the challenges again
  useEffect(() => {
    if (matchId === null) reloadChallenges();
  }, [matchId, screen, reloadChallenges]);

  // The player of the header; read again after each match, which may change the race shown, and when a
  // screen closes: a save of the card or a purchase may have put a new email account on chain.
  useEffect(() => {
    if (!session || matchId !== null || screen !== null || cardOf !== null) return;
    session.server
      .card()
      .then(setMyCard)
      .catch(() => undefined);
  }, [session, matchId, screen, cardOf]);
  // Which ads play, and whether the player owns No ads; a purchase in the shop updates it too.
  useEffect(() => {
    session?.server
      .ads()
      .then(configureAds)
      .catch(() => undefined);
  }, [session]);
  const openCard = (playerId: number) => setCardOf({ playerId: playerId === myCard?.playerId ? null : playerId });

  /** The screen under the header: the welcome page, a card, a screen of the home page, the home page itself, or a match. */
  const mainScreen = (current: Session) => {
    if (showWelcome)
      return (
        <Welcome
          session={current}
          error={signInError}
          signInFirst={welcome === "signin"}
          onHome={() => setWelcome("none")}
          onOpen={(id) => {
            setWelcome("none");
            open(id);
          }}
        />
      );
    if (showCard)
      return (
        <CardScreen
          session={current}
          playerId={cardOf.playerId}
          onBack={() => setCardOf(null)}
          onSignIn={() => {
            setCardOf(null);
            setWelcome("signin");
          }}
          onSaved={setMyCard}
          onShop={() => {
            setCardOf(null);
            setScreen("shop");
          }}
          onOpen={(id) => {
            setCardOf(null);
            open(id);
          }}
        />
      );
    if (showScreen === "challenges")
      return (
        <ChallengesScreen
          session={current}
          view={challenges.view}
          onChange={challenges.setView}
          onBack={() => setScreen(null)}
          onShop={() => setScreen("shop")}
        />
      );
    if (showScreen === "story")
      return (
        <StoryScreen
          session={current}
          race={storyRace}
          nuggets={challenges.view?.nuggets ?? null}
          onBack={() => setScreen(null)}
          onOpen={(id) => {
            setScreen(null);
            open(id);
          }}
        />
      );
    if (showScreen === "shop")
      return (
        <ShopScreen
          session={current}
          view={challenges.view}
          avatar={myCard ? avatarIndex(myCard) : 0}
          onChange={challenges.setView}
          onBack={() => setScreen(null)}
        />
      );
    if (matchId === null)
      return (
        <Lobby
          session={current}
          onOpen={open}
          onSignIn={() => setWelcome("signin")}
          onPlayer={openCard}
          challenges={challenges.view}
          onChallenges={() => setScreen("challenges")}
          onStory={(race) => {
            setStoryRace(race);
            setScreen("story");
          }}
        />
      );
    return (
      <MatchScreen
        key={matchId}
        session={current}
        id={matchId}
        onLeave={() => open(null)}
        onOpen={open}
        onStory={() => {
          open(null);
          setScreen("story");
        }}
      />
    );
  };

  // On a laptop the app shows inside a phone frame, so it looks and plays
  // the same everywhere (styles/phone-frame.css).
  return (
    <div className="phone">
      <div className="app">
        {/* The header of the home page: you on the left, the shop on the right. A match keeps the whole screen for the arena. */}
        {home && (
          <Header
            session={session}
            card={myCard}
            challenges={challenges.view}
            onCard={() => setCardOf({ playerId: null })}
            onChallenges={() => setScreen("challenges")}
            onShop={() => setScreen("shop")}
            onSignIn={() => setWelcome("signin")}
          />
        )}

        <main>
          {phase.kind === "loading" && <p className="center">{phase.text}</p>}
          {phase.kind === "error" && (
            <div className="card error-card">
              <h2>Cannot reach the game server</h2>
              <p>{phase.message}</p>
            </div>
          )}
          {session && mainScreen(session)}
        </main>
        <AdBreak />
      </div>
    </div>
  );
}

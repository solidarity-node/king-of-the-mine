import { useEffect, useState } from "react";
import { Race, messageOf, type PlayerCard } from "@kingofthemine/core";
import { AdBreak } from "./shop/AdBreak.tsx";
import { configureAds } from "./lib/ads.ts";
import { avatarIndex } from "./ui/Avatar.tsx";
import { CardScreen } from "./profile/Card.tsx";
import { ChallengesScreen } from "./profile/Challenges.tsx";
import { useChallenges } from "./profile/useChallenges.ts";
import { Header } from "./profile/Header.tsx";
import { ShopScreen } from "./shop/Shop.tsx";
import { Home } from "./home/Home.tsx";
import { MatchScreen } from "./match/MatchScreen.tsx";
import { StoryScreen } from "./story/Story.tsx";
import { SupportScreen } from "./support/Support.tsx";
import { finishEmailSignIn, openSession, welcomed, type Session } from "./lib/session.ts";
import { Welcome } from "./home/Welcome.tsx";

type Phase =
  | { kind: "loading"; text: string }
  | { kind: "error"; message: string }
  | { kind: "ready"; session: Session };

/**
 * The screen under the header, one at a time: the home page, the
 * welcome page (`signInFirst` when it opens at the sign-in), a miner's card
 * (the session's own, null, or another player's), the notice board of
 * the challenges, the shop, the story map, the support page,
 * or a match (`watching`: the friend whose side a spectator sees it
 * from).
 */
type Route =
  | { to: "home" }
  | { to: "welcome"; signInFirst: boolean }
  | { to: "card"; playerId: number | null }
  | { to: "challenges" | "shop" | "story" | "support" }
  | { to: "match"; id: number; watching?: number };

const home: Route = { to: "home" };

/** Where the app goes when no screen is asked for: home, or the welcome page on a device that never went past it. */
const homeOrWelcome = (): Route => (welcomed() ? home : { to: "welcome", signInFirst: false });

/** The route of the page's address: the match it names, so a reload comes back to it. */
function firstRoute(): Route {
  const id = Number(new URLSearchParams(location.search).get("match"));
  return id > 0 ? { to: "match", id } : homeOrWelcome();
}

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading", text: "Opening your account…" });
  const [route, setRoute] = useState<Route>(firstRoute);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [myCard, setMyCard] = useState<PlayerCard | null>(null);
  /** The race picked on the home page, played in the story levels. */
  const [storyRace, setStoryRace] = useState<Race>(Race.Gnome);

  useEffect(() => {
    void (async () => {
      // A sign-in link: finish it first, then open the session of the account.
      const token = new URLSearchParams(location.search).get("signin");
      if (token) {
        history.replaceState(null, "", location.pathname);
        setPhase({ kind: "loading", text: "Signing you in…" });
        try {
          await finishEmailSignIn(token);
          setRoute((current) => (current.to === "welcome" ? home : current));
        } catch (failure) {
          setSignInError(messageOf(failure));
          setRoute((current) => (current.to === "match" ? current : { to: "welcome", signInFirst: true }));
        }
      }
      try {
        setPhase({ kind: "ready", session: await openSession() });
      } catch (failure) {
        setPhase({ kind: "error", message: messageOf(failure) });
      }
    })();
  }, []);

  /** Opens a match, with its number in the address; `watching` for a friend's match, seen from their side. */
  const openMatch = (id: number, watching?: number) => {
    setRoute(watching === undefined ? { to: "match", id } : { to: "match", id, watching });
    history.replaceState(null, "", `?match=${id}`);
  };
  /** Leaves the match for `then`, and its number leaves the address. */
  const leaveMatch = (then: Route) => {
    setRoute(then);
    history.replaceState(null, "", location.pathname);
  };
  const signIn = () => setRoute({ to: "welcome", signInFirst: true });

  const session = phase.kind === "ready" ? phase.session : null;
  const matchId = route.to === "match" ? route.id : null;
  const screen =
    route.to === "challenges" || route.to === "shop" || route.to === "story" || route.to === "support"
      ? route.to
      : null;
  const cardOpen = route.to === "card";
  const challenges = useChallenges(session);
  const reloadChallenges = challenges.reload;
  // Read again after each match, and when a screen opens or closes: at each change of place, out of a match.
  const place = matchId !== null ? "match" : (screen ?? "home");
  useEffect(() => {
    if (place !== "match") reloadChallenges();
  }, [place, reloadChallenges]);

  // The player of the header; read again after each match, which may change the race shown, and when a
  // screen closes: a save of the card or a purchase may have put a new email account on chain.
  useEffect(() => {
    if (!session || matchId !== null || screen !== null || cardOpen) return;
    session.server
      .card()
      .then(setMyCard)
      .catch(() => undefined);
  }, [session, matchId, screen, cardOpen]);
  // Which ads play, and whether the player owns No ads; a purchase in the shop updates it too.
  useEffect(() => {
    session?.server
      .ads()
      .then(configureAds)
      .catch(() => undefined);
  }, [session]);
  const openCard = (playerId: number) =>
    setRoute({ to: "card", playerId: playerId === myCard?.playerId ? null : playerId });

  /** The screen under the header. */
  const mainScreen = (current: Session) => {
    switch (route.to) {
      case "welcome":
        return (
          <Welcome
            session={current}
            error={signInError}
            signInFirst={route.signInFirst}
            onHome={() => setRoute(home)}
            onOpen={openMatch}
          />
        );
      case "card":
        return (
          <CardScreen
            session={current}
            playerId={route.playerId}
            onBack={() => setRoute(home)}
            onSignIn={signIn}
            onSaved={setMyCard}
            onShop={() => setRoute({ to: "shop" })}
            onOpen={openMatch}
          />
        );
      case "challenges":
        return (
          <ChallengesScreen
            session={current}
            view={challenges.view}
            onChange={challenges.setView}
            onBack={() => setRoute(home)}
            onShop={() => setRoute({ to: "shop" })}
          />
        );
      case "story":
        return (
          <StoryScreen
            session={current}
            race={storyRace}
            nuggets={challenges.view?.nuggets ?? null}
            onBack={() => setRoute(home)}
            onOpen={openMatch}
          />
        );
      case "shop":
        return (
          <ShopScreen
            session={current}
            view={challenges.view}
            avatar={myCard ? avatarIndex(myCard) : 0}
            onChange={challenges.setView}
            onBack={() => setRoute(home)}
          />
        );
      case "support":
        return <SupportScreen session={current} onBack={() => setRoute(home)} />;
      case "home":
        return (
          <Home
            session={current}
            onOpen={(id) => openMatch(id)}
            onWatch={openMatch}
            onSignIn={signIn}
            onPlayer={openCard}
            challenges={challenges.view}
            onChallenges={() => setRoute({ to: "challenges" })}
            onStory={(race) => {
              setStoryRace(race);
              setRoute({ to: "story" });
            }}
          />
        );
      case "match":
        return (
          <MatchScreen
            key={route.id}
            session={current}
            id={route.id}
            watching={route.watching ?? null}
            onLeave={() => leaveMatch(homeOrWelcome())}
            onOpen={openMatch}
            onStory={() => leaveMatch({ to: "story" })}
          />
        );
    }
  };

  // On a laptop the app shows inside a phone frame, so it looks and plays
  // the same everywhere (styles/phone-frame.css).
  return (
    <div className="phone">
      <div className="app">
        {/* The header of the home page: you on the left, the shop on the right. A match keeps the whole screen for the arena. */}
        {session && route.to === "home" && (
          <Header
            session={session}
            card={myCard}
            challenges={challenges.view}
            onCard={() => setRoute({ to: "card", playerId: null })}
            onChallenges={() => setRoute({ to: "challenges" })}
            onShop={() => setRoute({ to: "shop" })}
            onSupport={() => setRoute({ to: "support" })}
            onSignIn={signIn}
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

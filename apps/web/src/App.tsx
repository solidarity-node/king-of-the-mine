import { useEffect, useState } from "react";
import type { PlayerCard } from "@clickerwars/core";
import { Avatar, avatarIndex } from "./Avatar.tsx";
import { CardScreen } from "./Card.tsx";
import { Lobby } from "./Lobby.tsx";
import { MatchScreen } from "./MatchScreen.tsx";
import { shortAddress } from "./names.ts";
import { LevelChip, useProfile } from "./Progress.tsx";
import { finishEmailSignIn, openSession, signOut, welcomed, type Session } from "./session.ts";
import { Welcome } from "./Welcome.tsx";

type Phase = { kind: "loading"; text: string } | { kind: "error"; message: string } | { kind: "ready"; session: Session };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading", text: "Opening your account…" });
  // The welcome page: shown on the first visit, and opened at the sign-in from the top bar.
  const [welcome, setWelcome] = useState<"none" | "intro" | "signin">(() => (welcomed() ? "none" : "intro"));
  const [signInError, setSignInError] = useState<string | null>(null);
  // The miner's card on screen: the session's own (null), or another player's, by their number on the chain.
  const [cardOf, setCardOf] = useState<{ playerId: number | null } | null>(null);
  const [myCard, setMyCard] = useState<PlayerCard | null>(null);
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
          setSignInError(message(e));
          setWelcome("signin");
        }
      }
      try {
        setPhase({ kind: "ready", session: await openSession() });
      } catch (e) {
        setPhase({ kind: "error", message: message(e) });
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

  // The avatar of the top bar; read again after each match, which may change the race shown.
  useEffect(() => {
    if (!session || matchId !== null) return;
    session.server
      .card()
      .then(setMyCard)
      .catch(() => undefined);
  }, [session, matchId]);
  const openCard = (playerId: number) => setCardOf({ playerId: playerId === myCard?.playerId ? null : playerId });

  // On a laptop the app shows inside a phone frame, so it looks and plays
  // the same everywhere (styles.css, "The phone frame").
  return (
    <div className="phone">
      <div className="app">
        {/* The home page shows the big logo itself; a match keeps the whole screen for the arena. */}
        {matchId === null && !showWelcome && !showCard && (
          <header className="topbar bare">
            {session && (
              <div className="account" title={session.address}>
                <button className="topbar-avatar" onClick={() => setCardOf({ playerId: null })} aria-label="Your card">
                  <Avatar index={myCard ? avatarIndex(myCard) : 0} size={30} />
                </button>
                <AccountChip session={session} onSignIn={() => setWelcome("signin")} />
                <TopbarLevel session={session} />
              </div>
            )}
          </header>
        )}

        <main>
          {phase.kind === "loading" && <p className="center">{phase.text}</p>}
          {phase.kind === "error" && (
            <div className="card error-card">
              <h2>Cannot reach the game server</h2>
              <p>{phase.message}</p>
            </div>
          )}
          {session &&
            (showWelcome ? (
              <Welcome
                session={session}
                error={signInError}
                signInFirst={welcome === "signin"}
                onHome={() => setWelcome("none")}
                onOpen={(id) => {
                  setWelcome("none");
                  open(id);
                }}
              />
            ) : showCard ? (
              <CardScreen
                session={session}
                playerId={cardOf.playerId}
                onBack={() => setCardOf(null)}
                onSignIn={() => {
                  setCardOf(null);
                  setWelcome("signin");
                }}
                onSaved={setMyCard}
              >
                <div className="mcard-account">
                  <AccountChip session={session} onSignIn={() => setWelcome("signin")} />
                </div>
              </CardScreen>
            ) : matchId === null ? (
              <Lobby session={session} onOpen={open} onSignIn={() => setWelcome("signin")} onPlayer={openCard} />
            ) : (
              <MatchScreen session={session} id={matchId} onLeave={() => open(null)} />
            ))}
        </main>
      </div>
    </div>
  );
}

/** Who plays on this device: the guest, with a way to sign in, or the account, with a way out. */
function AccountChip({ session, onSignIn }: { session: Session; onSignIn: () => void }) {
  const { account } = session;
  if (!account) {
    return (
      <button className="chip chip-button" onClick={onSignIn}>
        Guest {shortAddress(session.address)} · Sign in
      </button>
    );
  }
  const label = account.kind === "email" ? account.label : `Wallet ${shortAddress(account.label)}`;
  return (
    <button
      className="chip chip-button"
      title="Sign out"
      onClick={() => {
        if (!confirm(`Sign out of ${label}? This device will play as a new guest; your level and rating stay with your account.`)) return;
        signOut();
        location.reload();
      }}
    >
      {label} · Sign out
    </button>
  );
}

/** The level chip of the home page's top bar. */
function TopbarLevel({ session }: { session: Session }) {
  return <LevelChip profile={useProfile(session)} />;
}

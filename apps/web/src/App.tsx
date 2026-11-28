import { useEffect, useState } from "react";
import { Lobby } from "./Lobby.tsx";
import { MatchScreen } from "./MatchScreen.tsx";
import { gnot, shortAddress } from "./names.ts";
import { fundIfNeeded, openGuestSession, type Session } from "./session.ts";

type Phase = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; session: Session };

export function App() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });
  const [balance, setBalance] = useState<number | null>(null);
  const [matchId, setMatchId] = useState<number | null>(() => {
    const id = Number(new URLSearchParams(location.search).get("match"));
    return id > 0 ? id : null;
  });

  useEffect(() => {
    openGuestSession()
      .then(async (session) => {
        setPhase({ kind: "ready", session });
        setBalance(await fundIfNeeded(session));
      })
      .catch((e: unknown) => setPhase({ kind: "error", message: e instanceof Error ? e.message : String(e) }));
  }, []);

  // Every move spends GNOT (fees and storage deposits): keep the balance
  // shown current, and top it up from the faucet when it runs low.
  const session = phase.kind === "ready" ? phase.session : null;
  useEffect(() => {
    if (!session) return;
    const timer = setInterval(() => {
      fundIfNeeded(session)
        .catch(() => session.signer.balanceUgnot())
        .then(setBalance)
        .catch(() => undefined);
    }, 20_000);
    return () => clearInterval(timer);
  }, [session]);

  const open = (id: number | null) => {
    setMatchId(id);
    history.replaceState(null, "", id ? `?match=${id}` : location.pathname);
  };

  // On a laptop the app shows inside a phone frame, so it looks and plays
  // the same everywhere (styles.css, "The phone frame").
  return (
    <div className="phone">
      <div className="app">
        {/* The home page shows the big logo itself; a match keeps the whole screen for the arena. */}
        {matchId === null && (
          <header className="topbar bare">
            {phase.kind === "ready" && (
              <div className="account" title={phase.session.address}>
                <span className="chip">Guest {shortAddress(phase.session.address)}</span>
                <span className="chip">{balance === null ? "…" : `${gnot(balance)} GNOT`}</span>
              </div>
            )}
          </header>
        )}

        <main>
          {phase.kind === "loading" && <p className="center">Opening your guest account…</p>}
          {phase.kind === "error" && (
            <div className="card error-card">
              <h2>Cannot reach the chain</h2>
              <p>{phase.message}</p>
            </div>
          )}
          {phase.kind === "ready" &&
            (matchId === null ? (
              <Lobby session={phase.session} onOpen={open} />
            ) : (
              <MatchScreen session={phase.session} id={matchId} onLeave={() => open(null)} />
            ))}
        </main>
      </div>
    </div>
  );
}

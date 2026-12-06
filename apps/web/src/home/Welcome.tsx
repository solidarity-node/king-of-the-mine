import { useEffect, useRef, useState } from "react";
import { BotLevel, Format, Length, Race, messageOf } from "@kingofthemine/core";
import { useCaveColors } from "../ui/CaveScene.tsx";
import { useProfile } from "../profile/useProfile.ts";
import { durationWords } from "../lib/names.ts";
import { markWelcomed, type Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { RankingBoardView } from "./Ranking.tsx";
import { WelcomeHero } from "./WelcomeHero.tsx";
import { GuestPerks, LevelsAndTitles, MatchSteps } from "./WelcomeSections.tsx";
import { SignInSection, type SignInWay } from "./WelcomeSignIn.tsx";

// The first page: the name and a face-off, a sign-in
// card for a guest, how a match goes, the ranking, the levels, the sign-in by
// email or wallet, and "Dig in!" docked at the bottom.

export function Welcome({
  session,
  error,
  signInFirst,
  onHome,
  onOpen,
}: {
  session: Session;
  error: string | null;
  /** Opens the page at the sign-in. */
  signInFirst: boolean;
  onHome: () => void;
  onOpen: (id: number) => void;
}) {
  useCaveColors();
  const profile = useProfile(session);
  // The server's rules: the first match's length, the ranked level and the titles.
  const facts = useHelpFacts(session.server);
  const firstLength = facts?.seconds[Length.Short];
  const guest = !session.account;
  const [open, setOpen] = useState<SignInWay>(signInFirst || error ? "email" : "none");
  const [step, setStep] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(error);
  const signInRef = useRef<HTMLElement>(null);
  const busy = step !== null;

  // Brings the sign-in above the dock once it is open: after the render, on the next frame. Each request is a new object.
  const [scrollRequest, setScrollRequest] = useState<{ behavior: ScrollBehavior } | null>(() =>
    signInFirst || error ? { behavior: "instant" } : null,
  );
  useEffect(() => {
    if (!scrollRequest) return;
    const { behavior } = scrollRequest;
    requestAnimationFrame(() => signInRef.current?.scrollIntoView({ behavior, block: "end" }));
  }, [scrollRequest]);
  const showSignIn = () => {
    setOpen((way) => (way === "none" ? "email" : way));
    setScrollRequest({ behavior: "smooth" });
  };

  const digIn = async () => {
    setFailed(null);
    setStep("Finding you a rival…");
    try {
      const id = await session.client.createMatch(Format.Duel, Length.Short, Race.Gnome);
      await session.server.fillWithBots(id, BotLevel.Easy); // a first match: gentle bots
      markWelcomed();
      onOpen(id);
    } catch (failure) {
      setFailed(messageOf(failure));
      setStep(null);
    }
  };

  return (
    <div className="versus">
      <WelcomeHero />
      <p className="vs-line">
        Two gem mines. {firstLength ? `${durationWords(firstLength)}.` : "A few minutes."}
        <br />
        The biggest hoard wins.
      </p>
      {guest && <GuestPerks onSignIn={showSignIn} />}
      <p className="vs-more" aria-hidden="true">
        ▼ How it works, the ranking
      </p>

      <MatchSteps />

      <section className="vs-sec">
        <h2>
          Climb the ranking
          <small>
            Signed-in players{facts ? ` at level ${facts.rankedLevel}` : ""} play ranked matches. The best miners of the
            mountain:
          </small>
        </h2>
        <RankingBoardView session={session} onSignIn={guest ? showSignIn : undefined} />
      </section>

      <LevelsAndTitles profile={profile} titles={facts?.titles ?? []} />

      {guest && (
        <SignInSection
          session={session}
          sectionRef={signInRef}
          open={open}
          onOpen={setOpen}
          busy={busy}
          onStep={setStep}
          onFailed={setFailed}
        />
      )}

      <div className="vs-dock">
        {step && (
          <p className="vs-step" aria-live="polite">
            {step}
          </p>
        )}
        {failed && <p className="error banner">{failed}</p>}
        <button type="button" className="vs-go purple" disabled={busy} onClick={() => void digIn()}>
          Dig in!<small>a match against a bot, right now{guest && " · no account"}</small>
        </button>
        <p className="vs-ways">
          <button
            type="button"
            onClick={() => {
              markWelcomed();
              onHome();
            }}
          >
            Look around first
          </button>
        </p>
      </div>
    </div>
  );
}

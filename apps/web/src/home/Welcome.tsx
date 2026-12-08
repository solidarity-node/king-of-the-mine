import { useRef, useState } from "react";
import { BotLevel, Format, Length, Race, messageOf } from "@kingofthemine/core";
import { useCaveColors } from "../ui/CaveScene.tsx";
import { useProfile } from "../profile/useProfile.ts";
import { durationWords } from "../lib/names.ts";
import { markWelcomed, type Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { RankingBoardView } from "./Ranking.tsx";
import { WelcomeHero } from "./WelcomeHero.tsx";
import { LevelsAndTitles, MatchSteps } from "./WelcomeSections.tsx";
import { SignInDoors, SignInSheet, type SignInWay } from "./WelcomeSignIn.tsx";
import { hook } from "./welcomeText.ts";

// The first page: the name, its slogan and a face-off, the hook, for a guest
// the two doors of the sign-in (Email and Wallet, each opening its sheet),
// how a match goes, the ranking, the levels, and "Dig in!" docked at the bottom.

export function Welcome({
  session,
  error,
  onHome,
  onOpen,
}: {
  session: Session;
  /** Why a sign-in link failed: it opens the email sheet with it. */
  error: string | null;
  onHome: () => void;
  onOpen: (id: number) => void;
}) {
  useCaveColors();
  const profile = useProfile(session);
  // The server's rules: the first match's length, the ranked level and the titles.
  const facts = useHelpFacts(session.server);
  const firstLength = facts?.seconds[Length.Short];
  const guest = !session.account;
  const [way, setWay] = useState<SignInWay>(error ? "email" : "none");
  const [step, setStep] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(error);
  const doorsRef = useRef<HTMLElement>(null);
  const busy = step !== null;

  // A door opens its sheet, and closing it leaves: what failed before does not follow.
  const openWay = (next: SignInWay) => {
    setFailed(null);
    setWay(next);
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
        {hook}
        <small>
          Two gem mines. {firstLength ? `${durationWords(firstLength)}.` : "A few minutes."} The biggest hoard wins.
        </small>
      </p>
      {guest && <SignInDoors sectionRef={doorsRef} onOpen={openWay} />}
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
        <RankingBoardView
          session={session}
          onSignIn={guest ? () => doorsRef.current?.scrollIntoView({ behavior: "smooth", block: "center" }) : undefined}
        />
      </section>

      <LevelsAndTitles profile={profile} titles={facts?.titles ?? []} />

      <div className="vs-dock">
        {way === "none" && step && (
          <p className="vs-step" aria-live="polite">
            {step}
          </p>
        )}
        {way === "none" && failed && <p className="error banner">{failed}</p>}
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

      {guest && (
        <SignInSheet
          session={session}
          way={way}
          onClose={() => openWay("none")}
          busy={busy}
          step={step}
          failed={failed}
          onStep={setStep}
          onFailed={setFailed}
        />
      )}
    </div>
  );
}

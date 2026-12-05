import { useEffect, useRef, useState } from "react";
import { BotLevel, Format, Length, Race } from "@clickerwars/core";
import { RaceArt } from "./RaceArt.tsx";
import { Art } from "./Art.tsx";
import { useCaveColors } from "./CaveScene.tsx";
import { CrownIcon, TitleLogo } from "./Logo.tsx";
import { LevelChip, useProfile } from "./Progress.tsx";
import { RankingBoardView } from "./Ranking.tsx";
import { markWelcomed, type Session } from "./session.ts";
import { connectWallet, hasAdena } from "./wallet.ts";

// The first page (public/mockups/versus.html,
// then option C of public/mockups/welcome-signin.html on 5 December): the
// crowned name and a face-off say what the game is; right under them, for a
// guest, a card says what signing in gives (the story kept on every device,
// ranked matches, friends) with a big Sign in button. Below, as you scroll,
// how a match goes, the ranking of the chain, what levels unlock, and the
// sign-in itself, by email (a magic link) or with a wallet (Adena). "Dig in!"
// stays at the bottom: a match against a bot, at once, as a guest. The page
// shows on the first visit, and again, opened at the sign-in, from "Sign in"
// in the top bar.

type Open = "none" | "email" | "wallet";

const steps = [
  { art: "gem", title: "Mine", text: "Tap the crystal: every tap is a gem." },
  { art: "prospector", title: "Build", text: "Buy mines that dig gems every second. Spend wisely: what you hold is your score." },
  { art: "raid", title: "Raid and guard", text: "Steal their gems, send rats or rocks into their mine. When they strike back, tap the intruders to chase them out." },
  { art: "strongbox", title: "Win", text: "When the clock hits 0:00, the biggest hoard wins." },
] as const;

const raceNames = ["Crystal Growers", "Gem Slimes", "Rock Golems", "Spark Wisps"];
const titles = [
  { name: "Tunneler", level: 10 },
  { name: "Gem Hunter", level: 25 },
  { name: "Gem Baron", level: 50 },
  { name: "Mountain King", level: 100 },
];

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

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
  const guest = !session.account;
  const [open, setOpen] = useState<Open>(signInFirst || error ? "email" : "none");
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState<{ to: string; devLink?: string } | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(error);
  const signInRef = useRef<HTMLElement>(null);
  const busy = step !== null;

  // Brings the sign-in above the dock once it is open: after the render, on the next frame.
  const scrollBehavior = useRef<ScrollBehavior | null>(signInFirst || error ? "instant" : null);
  const [scrollTick, setScrollTick] = useState(0);
  useEffect(() => {
    const behavior = scrollBehavior.current;
    if (!behavior) return;
    scrollBehavior.current = null;
    requestAnimationFrame(() => signInRef.current?.scrollIntoView({ behavior, block: "end" }));
  }, [scrollTick]);
  const showSignIn = () => {
    setOpen((o) => (o === "none" ? "email" : o));
    scrollBehavior.current = "smooth";
    setScrollTick((t) => t + 1);
  };

  const digIn = async () => {
    setFailed(null);
    setStep("Finding you a rival…");
    try {
      const id = await session.client.createMatch(Format.Duel, Length.Short, Race.Gnome);
      await session.server.fillWithBots(id, BotLevel.Easy); // a first match: gentle bots
      markWelcomed();
      onOpen(id);
    } catch (e) {
      setFailed(message(e));
      setStep(null);
    }
  };

  const sendLink = async () => {
    setFailed(null);
    setStep("Sending the link…");
    try {
      const out = await session.server.startEmailSignIn(email);
      setSent({ to: email.trim(), devLink: out.devLink });
    } catch (e) {
      setFailed(message(e));
    } finally {
      setStep(null);
    }
  };

  const wallet = async () => {
    setFailed(null);
    try {
      await connectWallet(setStep);
      location.reload();
    } catch (e) {
      setFailed(message(e));
      setStep(null);
    }
  };

  const level = profile?.level ?? 1;

  return (
    <div className="versus">
      <section className="vs-hero" aria-label="King of the Mine: you against a rival">
        <div className="vs-top" />
        <div className="vs-bot" />
        <h1 className="vs-logo">
          <TitleLogo />
        </h1>
        <svg className="vs-bolt" viewBox="0 0 390 140" preserveAspectRatio="none" aria-hidden="true">
          <path d="M0 112 L120 64 L105 88 L250 34 L232 62 L390 6" fill="none" stroke="#ffd86b" strokeWidth="7" strokeLinejoin="round" />
          <path d="M0 112 L120 64 L105 88 L250 34 L232 62 L390 6" fill="none" stroke="#fff" strokeWidth="2" />
        </svg>
        <div className="vs-goblin" aria-hidden="true">
          <RaceArt race={Race.Goblin} size={124} />
        </div>
        <div className="vs-gnome" aria-hidden="true">
          <RaceArt race={Race.Gnome} size={124} />
        </div>
        <div className="vs-name rival">
          Rival<small>a player, or a bot</small>
          <span className="vs-pile">
            <Art name="gem" size={16} />
            100
          </span>
        </div>
        <div className="vs-name you">
          You<small>pick your race</small>
          <span className="vs-pile">
            <Art name="gem" size={16} />
            100
          </span>
        </div>
        <div className="vs-vs" aria-hidden="true">
          VS
        </div>
        <div className="vs-clock">⏱ 3:00</div>
      </section>
      <p className="vs-line">
        Two gem mines. 3 minutes.
        <br />
        The biggest hoard wins.
      </p>
      {guest && (
        <section className="vs-join" aria-label="What signing in gives">
          <h2>Sign in for the whole mine</h2>
          <ul>
            <li>
              <span className="vs-perk">
                <Art name="mine-shaft" size={34} />
              </span>
              Story<small>saved on every device</small>
            </li>
            <li>
              <span className="vs-perk">
                <CrownIcon size={34} />
              </span>
              Ranked<small>climb the ranking</small>
            </li>
            <li>
              <span className="vs-perk vs-faces">
                <RaceArt race={Race.Gnome} size={30} />
                <RaceArt race={Race.Goblin} size={30} />
              </span>
              Friends<small>play together</small>
            </li>
          </ul>
          <button className="vs-go" onClick={showSignIn}>
            Sign in<small>with an email or a wallet · free</small>
          </button>
        </section>
      )}
      <p className="vs-more" aria-hidden="true">
        ▼ How it works, the ranking
      </p>

      <section className="vs-sec">
        <h2>
          How a match goes<small>Three things to do, all at once.</small>
        </h2>
        <ol className="vs-steps">
          {steps.map((s) => (
            <li key={s.title} className={s.title === "Win" ? "win" : ""}>
              <Art name={s.art} size={52} />
              <div>
                <b>{s.title}</b>
                <span>{s.text}</span>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section className="vs-sec">
        <h2>
          Climb the ranking<small>Signed-in players at level 5 play ranked matches. The best miners of the mountain:</small>
        </h2>
        <RankingBoardView session={session} onSignIn={guest ? showSignIn : undefined} />
      </section>

      <section className="vs-sec">
        <h2>
          Level up, unlock more<small>Every match gives experience. Levels never stop.</small>
        </h2>
        {profile && (
          <p className="vs-level">
            You are <LevelChip profile={profile} />
          </p>
        )}
        <ul className="vs-unlocks">
          {raceNames.map((name, race) => {
            const need = profile?.raceLevels[race] ?? 1;
            const locked = level < need;
            return (
              <li key={name} className={locked ? "locked" : ""}>
                <RaceArt race={race} size={46} />
                {name}
                <small>{need <= 1 ? "from the start" : locked ? `🔒 level ${need}` : `unlocked at ${need}`}</small>
              </li>
            );
          })}
        </ul>
        <ol className="vs-titles" aria-label="Titles">
          {titles.map((t) => (
            <li key={t.name} className={level >= t.level ? "on" : ""}>
              <span>
                {t.name}
                <small>Lv {t.level}</small>
              </span>
            </li>
          ))}
        </ol>
      </section>

      {guest && (
        <section className="vs-sec vs-signin" ref={signInRef} aria-label="Sign in">
          <h2>
            Sign in<small>Keep your story and your level on every device, enter the ranking and add friends. Or play as a guest right now.</small>
          </h2>
          <div className={`welcome-way ${open === "email" ? "open" : ""}`}>
            <button className="welcome-toggle" aria-expanded={open === "email"} onClick={() => setOpen(open === "email" ? "none" : "email")}>
              <b>With your email</b>
              <small>No password: we email you a link.</small>
            </button>
            {open === "email" &&
              (sent ? (
                <div className="welcome-body" aria-live="polite">
                  <p>
                    Check your inbox: we sent a link to <b>{sent.to}</b>. Open it on this phone or on any other.
                  </p>
                  {sent.devLink && (
                    <a className="btn small" href={sent.devLink}>
                      Open the link (development)
                    </a>
                  )}
                  <button className="btn ghost small" onClick={() => setSent(null)}>
                    Use another email
                  </button>
                </div>
              ) : (
                <form
                  className="welcome-body"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void sendLink();
                  }}
                >
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    aria-label="Your email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <button className="btn primary" disabled={busy || !email.trim()}>
                    Send the link
                  </button>
                  <small>Your email stays on our server, never on the chain.</small>
                </form>
              ))}
          </div>

          <div className={`welcome-way ${open === "wallet" ? "open" : ""}`}>
            <button className="welcome-toggle" aria-expanded={open === "wallet"} onClick={() => setOpen(open === "wallet" ? "none" : "wallet")}>
              <b>With a wallet</b>
              <small>Adena and a little GNOT: your level and rating belong to your wallet.</small>
            </button>
            {open === "wallet" && (
              <div className="welcome-body">
                {hasAdena() ? (
                  <>
                    <p>Adena asks you to approve one transaction. It sends 0.1 GNOT to a game key on this device, so that you play without approving every move.</p>
                    <button className="btn primary" disabled={busy} onClick={() => void wallet()}>
                      Connect Adena
                    </button>
                  </>
                ) : (
                  <p>
                    Install the{" "}
                    <a href="https://www.adena.app" target="_blank" rel="noreferrer">
                      Adena wallet
                    </a>{" "}
                    in this browser, then reload this page.
                  </p>
                )}
              </div>
            )}
          </div>
        </section>
      )}

      <div className="vs-dock">
        {step && (
          <p className="vs-step" aria-live="polite">
            {step}
          </p>
        )}
        {failed && <p className="error banner">{failed}</p>}
        <button className={`vs-go ${guest ? "purple" : ""}`} disabled={busy} onClick={() => void digIn()}>
          Dig in!<small>a match against a bot, right now{guest ? " · no account" : ""}</small>
        </button>
        <p className="vs-ways">
          <button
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

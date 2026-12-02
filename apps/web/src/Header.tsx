import { useEffect, useRef, useState } from "react";
import type { ChallengesView, PlayerCard } from "@clickerwars/core";
import { Avatar, avatarIndex } from "./Avatar.tsx";
import { playerPage } from "./Card.tsx";
import { Diamond, Nugget, frameClass } from "./Looks.tsx";
import { useProfile } from "./Progress.tsx";
import { shortAddress } from "./names.ts";
import { signOut, type Session } from "./session.ts";
import { SoundToggle, ViewToggle } from "./SoundToggle.tsx";
import { bigScreen } from "./view.ts";

// The header of the home page (option A of
// public/mockups/header.html): on the left, the player, whose pill opens a
// menu with their card, the challenges and their account; on the right, the
// shop with their nuggets and their diamonds (since 2 December, at the
// developer's request). A guest shows as "Guest": the g1… address of the
// device's key means nothing to a player.

/** The name of the session's player: their pseudonym, or what stands for it. */
export function myName(session: Session, card: PlayerCard | null): string {
  if (card?.name) return card.name;
  if (!session.account) return "Guest";
  // A new email account has no player on chain until its first match: its card has number 0.
  return card?.playerId ? `Player #${card.playerId}` : "Player";
}

export function Header({
  session,
  card,
  challenges,
  onCard,
  onChallenges,
  onShop,
  onSignIn,
}: {
  session: Session;
  card: PlayerCard | null;
  challenges: ChallengesView | null;
  onCard: () => void;
  onChallenges: () => void;
  onShop: () => void;
  onSignIn: () => void;
}) {
  const profile = useProfile(session);
  // The diamonds, read on chain through the shop, again each time the home page comes back.
  const [diamonds, setDiamonds] = useState<number | null>(null);
  useEffect(() => {
    session.server
      .shop()
      .then((v) => setDiamonds(v.chain ? v.diamonds : null))
      .catch(() => undefined);
  }, [session]);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const menu = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    setConfirming(false);
    pill.current?.focus();
  };
  useEffect(() => {
    if (!open) return;
    menu.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      setConfirming(false);
      pill.current?.focus();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);
  const go = (to: () => void) => () => {
    setOpen(false);
    setConfirming(false);
    to();
  };

  const { account } = session;
  const name = myName(session, card);
  const avatar = card ? avatarIndex(card) : 0;
  const share = profile ? Math.min(1, profile.levelXp / Math.max(1, profile.nextLevelXp)) : 0;
  const level = profile && (
    <>
      <span className={`hdr-lv ${profile.frame}`}>Lv {profile.level}</span>
      <span className="hdr-xp" aria-hidden="true">
        <i style={{ width: `${share * 100}%` }} />
      </span>
    </>
  );
  const done = challenges ? challenges.daily.filter((d) => d.n >= d.of).length : 0;
  const how = account ? (account.kind === "email" ? "Signed in with email" : "Signed in with Adena") : "Your progress stays on this device";
  const accountLabel = account ? (account.kind === "email" ? account.label : shortAddress(account.label)) : "";

  return (
    <header className="hdr">
      <button ref={pill} className="hdr-me" onClick={() => (open ? close() : setOpen(true))} aria-expanded={open} aria-haspopup="dialog" aria-label={`${name}: your menu`}>
        <span className="hdr-ava">
          <Avatar index={avatar} size={32} />
        </span>
        <span className="hdr-name">
          <b>{name}</b>
          <span className="hdr-level">{level}</span>
        </span>
        <svg className="hdr-chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
          <path d="M1.5 1.5L6 6l4.5-4.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
        {!account && <span className="hdr-dot" title="Not signed in" />}
      </button>

      <button
        className="hdr-shop"
        onClick={onShop}
        aria-label={`Shop${challenges ? `, ${challenges.nuggets} nuggets` : ""}${diamonds !== null ? `, ${diamonds} diamonds` : ""}`}
      >
        <BagIcon />
        <span className="hdr-shop-label">Shop</span>
        {challenges && (
          <>
            <span className="hdr-sep" aria-hidden="true" />
            <span className="hdr-count" title="Nuggets: earned by playing">
              <Nugget size={18} />
              {challenges.nuggets.toLocaleString("en-US")}
            </span>
          </>
        )}
        {diamonds !== null && (
          <span className="hdr-count" title="Diamonds: the premium currency">
            <Diamond size={18} />
            {diamonds.toLocaleString("en-US")}
          </span>
        )}
      </button>

      {open && (
        <>
          <div className="hdr-scrim" onClick={close} aria-hidden="true" />
          <div ref={menu} className="hdr-menu" role="dialog" aria-label="Your menu" tabIndex={-1}>
            <div className="hdr-who">
              <span className={`hdr-frame ${frameClass(challenges?.wearing.frame ?? "")}`}>
                <Avatar index={avatar} size={46} />
              </span>
              <div>
                <b>{name}</b>
                <small>{how}</small>
              </div>
            </div>
            {profile && (
              <div className="hdr-progress">
                {level}
                <span>
                  {profile.levelXp.toLocaleString("en-US")} / {profile.nextLevelXp.toLocaleString("en-US")} XP
                </span>
              </div>
            )}
            <ul className="hdr-list">
              <li>
                <button onClick={go(onCard)}>
                  <CardIcon />
                  <span>
                    My card<small>Avatar, name, frame and medals</small>
                  </span>
                </button>
              </li>
              <li>
                <button onClick={go(onChallenges)}>
                  <BoardIcon />
                  <span>
                    Challenges<small>Today's three, and the achievements</small>
                  </span>
                  {challenges && (
                    <b className="hdr-badge">
                      {done} / {challenges.daily.length}
                    </b>
                  )}
                </button>
              </li>
              <li>
                <SoundToggle className="" />
              </li>
              {bigScreen() && (
                <li>
                  <ViewToggle />
                </li>
              )}
              {account && !!card?.playerId && (
                <li>
                  <a href={playerPage(card.playerId)} target="_blank" rel="noreferrer" onClick={() => setOpen(false)}>
                    <ChainIcon />
                    <span>
                      My player on Gno.land<small>Your name, avatar and rating, on the chain</small>
                    </span>
                  </a>
                </li>
              )}
            </ul>
            {!account ? (
              <div className="hdr-account">
                <p>
                  <b>You play as a guest on this device.</b> Sign in with an email or an Adena wallet to keep your level, nuggets and skins on every device, and to be
                  ranked.
                </p>
                <button className="hdr-btn gold" onClick={go(onSignIn)}>
                  <KeyIcon /> Sign in
                </button>
              </div>
            ) : confirming ? (
              <div className="hdr-account">
                <p>
                  <b>Sign out of {accountLabel}?</b> This device will play as a new guest. Your level, rating and skins stay with your account.
                </p>
                <div className="hdr-row">
                  <button
                    className="hdr-btn red"
                    onClick={() => {
                      signOut();
                      location.reload();
                    }}
                  >
                    Sign out
                  </button>
                  <button className="hdr-btn ghost" onClick={() => setConfirming(false)}>
                    Stay
                  </button>
                </div>
              </div>
            ) : (
              <div className="hdr-account">
                <p>
                  {how}: <b>{accountLabel}</b>
                </p>
                <button className="hdr-btn out" onClick={() => setConfirming(true)}>
                  <DoorIcon /> Sign out
                </button>
              </div>
            )}
          </div>
        </>
      )}
    </header>
  );
}

function BagIcon() {
  return (
    <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
      <path d="M6.5 11.5h19l-1.5 14.8a2.2 2.2 0 0 1-2.2 2H10.2a2.2 2.2 0 0 1-2.2-2z" fill="#8f5bd6" stroke="#160f24" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M11.5 11.5V9.4a4.5 4.5 0 0 1 9 0v2.1" fill="none" stroke="#160f24" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M16 15.5l3.4 3.2-3.4 4.2-3.4-4.2z" fill="#c9a8ff" stroke="#160f24" strokeWidth="1.8" strokeLinejoin="round" />
    </svg>
  );
}

function CardIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <rect x="3" y="6" width="22" height="16" rx="3" fill="#4b2f7a" stroke="#160f24" strokeWidth="2.2" />
      <circle cx="10" cy="13" r="3" fill="#f2c6a0" stroke="#160f24" strokeWidth="1.8" />
      <path d="M6 19c.8-2.4 2.2-3.2 4-3.2s3.2.8 4 3.2" fill="#e05a4f" stroke="#160f24" strokeWidth="1.8" />
      <path d="M17 12h5M17 16h4" stroke="#ffd86b" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

function BoardIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <rect x="3" y="5" width="22" height="15" rx="2" fill="#a86b3c" stroke="#160f24" strokeWidth="2.2" />
      <path d="M9 20v5M19 20v5" stroke="#160f24" strokeWidth="2.4" strokeLinecap="round" />
      <rect x="6.5" y="8" width="6" height="7" fill="#fff3d6" stroke="#160f24" strokeWidth="1.6" transform="rotate(-6 9.5 11.5)" />
      <rect x="15" y="8" width="6" height="7" fill="#fff3d6" stroke="#160f24" strokeWidth="1.6" transform="rotate(5 18 11.5)" />
    </svg>
  );
}

function ChainIcon() {
  return (
    <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
      <rect x="3" y="9" width="13" height="10" rx="5" fill="none" stroke="#7fd3ff" strokeWidth="3" />
      <rect x="12" y="9" width="13" height="10" rx="5" fill="none" stroke="#7fd3ff" strokeWidth="3" />
    </svg>
  );
}

function KeyIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <circle cx="8" cy="12" r="4.5" fill="none" stroke="currentColor" strokeWidth="2.6" />
      <path d="M12.5 12H21M18 12v3.5M21 12v2.5" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

function DoorIcon() {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
      <path d="M13 4H6v16h7" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinejoin="round" />
      <path d="M11 12h10M17.5 8.5L21 12l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

import { useEffect, useRef, useState } from "react";
import type { ChallengesView, PlayerCard } from "@kingofthemine/core";
import { Avatar, avatarIndex } from "../ui/Avatar.tsx";
import { Diamond, Nugget } from "../ui/Rewards.tsx";
import type { Session } from "../lib/session.ts";
import { BagIcon } from "./HeaderIcons.tsx";
import { HeaderMenu } from "./HeaderMenu.tsx";
import { levelShare, myName, shopLabel } from "./headerText.ts";
import { useProfile } from "./useProfile.ts";

// The header of the home page: on the left, the
// player, whose pill opens a menu with their card, the challenges and their
// account (HeaderMenu.tsx); on the right, the shop with their nuggets and
// their diamonds. A guest shows as "Guest": the g1… address of the device's
// key means nothing to a player.

export function Header({
  session,
  card,
  challenges,
  onCard,
  onChallenges,
  onShop,
  onSupport,
  onSignIn,
}: {
  session: Session;
  card: PlayerCard | null;
  challenges: ChallengesView | null;
  onCard: () => void;
  onChallenges: () => void;
  onShop: () => void;
  onSupport: () => void;
  onSignIn: () => void;
}) {
  const profile = useProfile(session);
  // The diamonds, read on chain through the shop, again each time the home page comes back.
  const [diamonds, setDiamonds] = useState<number | null>(null);
  useEffect(() => {
    session.server
      .shop()
      .then((shop) => setDiamonds(shop.chain ? shop.diamonds : null))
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
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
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
  const name = myName(account, card);
  const avatar = card ? avatarIndex(card) : 0;
  const share = levelShare(profile);
  const level = profile && (
    <>
      <span className={`hdr-lv ${profile.frame}`}>Lv {profile.level}</span>
      <span className="hdr-xp" aria-hidden="true">
        <i style={{ width: `${share * 100}%` }} />
      </span>
    </>
  );

  return (
    <header className="hdr">
      <button
        type="button"
        ref={pill}
        className="hdr-me"
        onClick={() => (open ? close() : setOpen(true))}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`${name}: your menu`}
      >
        <span className="hdr-ava">
          <Avatar index={avatar} size={32} />
        </span>
        <span className="hdr-name">
          <b>{name}</b>
          <span className="hdr-level">{level}</span>
        </span>
        <svg className="hdr-chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true">
          <path
            d="M1.5 1.5L6 6l4.5-4.5"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {!account && <span className="hdr-dot" title="Not signed in" />}
      </button>

      <button type="button" className="hdr-shop" onClick={onShop} aria-label={shopLabel(challenges, diamonds)}>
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
        <HeaderMenu
          menuRef={menu}
          account={account}
          card={card}
          challenges={challenges}
          profile={profile}
          name={name}
          avatar={avatar}
          level={level}
          confirming={confirming}
          onConfirming={setConfirming}
          onClose={close}
          onCloseMenu={() => setOpen(false)}
          go={go}
          onCard={onCard}
          onChallenges={onChallenges}
          onSupport={onSupport}
          onSignIn={onSignIn}
        />
      )}
    </header>
  );
}

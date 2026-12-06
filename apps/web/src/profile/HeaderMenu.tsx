import type { ChallengesView, PlayerCard, PlayerProfile } from "@kingofthemine/core";
import { Avatar } from "../ui/Avatar.tsx";
import { frameClass } from "../ui/Rewards.tsx";
import { SoundToggle, ViewToggle } from "../ui/SoundToggle.tsx";
import { playerPage } from "../lib/chainLinks.ts";
import { signOut, type Account } from "../lib/session.ts";
import { bigScreen } from "../lib/view.ts";
import { BoardIcon, CardIcon, ChainIcon, DoorIcon, HelpIcon, KeyIcon } from "./HeaderIcons.tsx";
import { accountLabel, challengesDone, signInText } from "./headerText.ts";

/** The menu of the header's pill: who you are, your level, your card, the challenges, the settings, support and your account. */
export function HeaderMenu({
  menuRef,
  account,
  card,
  challenges,
  profile,
  name,
  avatar,
  level,
  confirming,
  onConfirming,
  onClose,
  onCloseMenu,
  go,
  onCard,
  onChallenges,
  onSupport,
  onSignIn,
}: {
  menuRef: React.RefObject<HTMLDivElement | null>;
  account: Account | null;
  card: PlayerCard | null;
  challenges: ChallengesView | null;
  profile: PlayerProfile | null;
  name: string;
  avatar: number;
  /** The level and its bar, as in the pill. */
  level: React.ReactNode;
  /** Whether the menu asks to confirm the sign-out. */
  confirming: boolean;
  onConfirming: (confirming: boolean) => void;
  /** Closes the menu and gives the focus back to the pill. */
  onClose: () => void;
  /** Closes the menu only, as a link to the chain opens. */
  onCloseMenu: () => void;
  /** Closes the menu, then runs `to`. */
  go: (to: () => void) => () => void;
  onCard: () => void;
  onChallenges: () => void;
  onSupport: () => void;
  onSignIn: () => void;
}) {
  const how = signInText(account);
  return (
    <>
      <div className="hdr-scrim" onClick={onClose} aria-hidden="true" />
      <div ref={menuRef} className="hdr-menu" role="dialog" aria-label="Your menu" tabIndex={-1}>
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
            <button type="button" onClick={go(onCard)}>
              <CardIcon />
              <span>
                My card<small>Avatar, name, frame and medals</small>
              </span>
            </button>
          </li>
          <li>
            <button type="button" onClick={go(onChallenges)}>
              <BoardIcon />
              <span>
                Challenges<small>Today's three, and the achievements</small>
              </span>
              {challenges && (
                <b className="hdr-badge">
                  {challengesDone(challenges)} / {challenges.daily.length}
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
          <li>
            <button type="button" onClick={go(onSupport)}>
              <HelpIcon />
              <span>
                Help & support<small>A bug, a purchase, a question: write to us</small>
              </span>
            </button>
          </li>
          {account && !!card?.playerId && (
            <li>
              <a href={playerPage(card.playerId)} target="_blank" rel="noreferrer" onClick={onCloseMenu}>
                <ChainIcon />
                <span>
                  My player on Gno.land<small>Your name, avatar and rating, on the chain</small>
                </span>
              </a>
            </li>
          )}
        </ul>
        <AccountBox account={account} confirming={confirming} onConfirming={onConfirming} onSignIn={go(onSignIn)} />
      </div>
    </>
  );
}

/** The bottom of the menu: a guest's sign-in, the account and its sign-out, or the sign-out to confirm. */
function AccountBox({
  account,
  confirming,
  onConfirming,
  onSignIn,
}: {
  account: Account | null;
  confirming: boolean;
  onConfirming: (confirming: boolean) => void;
  onSignIn: () => void;
}) {
  if (!account)
    return (
      <div className="hdr-account">
        <p>
          <b>You play as a guest on this device.</b> Sign in with an email or an Adena wallet to keep your level,
          nuggets and skins on every device, and to be ranked.
        </p>
        <button type="button" className="hdr-btn gold" onClick={onSignIn}>
          <KeyIcon /> Sign in
        </button>
      </div>
    );
  if (confirming)
    return (
      <div className="hdr-account">
        <p>
          <b>Sign out of {accountLabel(account)}?</b> This device will play as a new guest. Your level, rating and skins
          stay with your account.
        </p>
        <div className="hdr-row">
          <button
            type="button"
            className="hdr-btn red"
            onClick={() => {
              signOut();
              location.reload();
            }}
          >
            Sign out
          </button>
          <button type="button" className="hdr-btn ghost" onClick={() => onConfirming(false)}>
            Stay
          </button>
        </div>
      </div>
    );
  return (
    <div className="hdr-account">
      <p>
        {signInText(account)}: <b>{accountLabel(account)}</b>
      </p>
      <button type="button" className="hdr-btn out" onClick={() => onConfirming(true)}>
        <DoorIcon /> Sign out
      </button>
    </div>
  );
}

import { useEffect, useState } from "react";
import { Format, type FriendInvite, type FriendView, type FriendsView } from "@kingofthemine/core";
import { Avatar, avatarIndex } from "../ui/Avatar.tsx";
import { RaceArt } from "../ui/RaceArt.tsx";
import { pollEvery } from "../lib/hooks.ts";
import { formatName, lengthName, seconds } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";
import { stripLine, stripTitle } from "./friendsText.ts";

// Friends: a thin strip on the home page with your
// friends' faces, green when online and gold in a match, and the requests to
// answer; a tap opens the friends sheet (FriendsSheet.tsx), which adds a
// friend by name, invites one to a match only for you, answers the requests,
// and ranks you among your friends. An invite arrives as a gold banner at the
// top of the home page. The server keeps the friends and says who is where;
// the app only shows it.

export type FriendsTab = "friends" | "requests" | "ranking";

/** How often the home page reads the friends, in milliseconds. */
const friendsReadEvery = 5_000;

/** The friends of the session's player, read every few seconds while the home page is open; asking tells the server they are in the app. */
export function useFriends(session: Session): { view: FriendsView | null; setView: (view: FriendsView) => void } {
  const [view, setView] = useState<FriendsView | null>(null);
  useEffect(() => pollEvery(() => session.server.friends(), friendsReadEvery, setView), [session]);
  return { view, setView };
}

/** A friend's face: their avatar in a ring, green when online, gold in a match. */
export function FriendFace({ friend, size }: { friend: FriendView; size: number }) {
  return (
    <span className={`friend-face ${friend.status}`} style={{ width: size, height: size }}>
      <Avatar index={avatarIndex(friend)} size={size} />
      <i aria-hidden="true" />
    </span>
  );
}

/**
 * Friends on the home page, as a thin strip under the play panel: their
 * faces, who is online or playing, and the requests to answer; a tap opens
 * the friends sheet, where one adds, invites and watches. A guest sees why
 * to sign in.
 */
export function FriendsStrip({
  view,
  now,
  onSheet,
  onSignIn,
}: {
  view: FriendsView | null;
  now: number;
  onSheet: (tab: FriendsTab) => void;
  onSignIn?: () => void;
}) {
  if (view?.need)
    return (
      <div className="home-friends">
        <span className="home-friends-faces" aria-hidden="true">
          <RaceArt race={1} size={30} />
          <RaceArt race={2} size={30} />
        </span>
        <span className="home-friends-text">
          <b>Play with friends</b>
          <small>
            {view.need === "signin"
              ? "Sign in to add them, and invite them to a match only for you"
              : "Play one match first: then you can add them"}
          </small>
        </span>
        {view.need === "signin" && onSignIn && (
          <button type="button" className="home-friends-btn" onClick={onSignIn}>
            Sign in
          </button>
        )}
      </div>
    );
  // The faces: who is online first.
  const faces = [...(view?.friends ?? [])]
    .sort((x, y) => Number(y.status !== "offline") - Number(x.status !== "offline"))
    .slice(0, 3);
  const requests = view?.received.length ?? 0;
  return (
    <button type="button" className="home-friends" onClick={() => onSheet(requests > 0 ? "requests" : "friends")}>
      <span className="home-friends-faces" aria-hidden="true">
        {faces.length > 0 ? (
          faces.map((friend) => <FriendFace key={friend.playerId} friend={friend} size={30} />)
        ) : (
          <span className="home-friends-plus">+</span>
        )}
      </span>
      <span className="home-friends-text">
        <b>{stripTitle(view)}</b>
        <small>{stripLine(view, now)}</small>
      </span>
      {requests > 0 ? (
        <span className="home-friends-badge">{requests} to answer</span>
      ) : (
        <span className="home-friends-btn">Open</span>
      )}
    </button>
  );
}

/** An invite to a match only for friends, at the top of the home page. */
export function InviteBanner({
  invite,
  lengthSeconds,
  now,
  busy,
  onJoin,
  onDecline,
}: {
  invite: FriendInvite;
  /** How long a match of each length lasts (HelpFacts.seconds); undefined until it is read. */
  lengthSeconds: readonly number[] | undefined;
  now: number;
  busy: boolean;
  onJoin: () => void;
  onDecline: () => void;
}) {
  return (
    <div className="friends-invite" role="status">
      <span className="friends-invite-text">
        <b>{invite.fromName} invites you</b>
        <small>
          {formatName(invite.format)}, {lengthName(invite.length, lengthSeconds)} ·{" "}
          {invite.format === Format.Teams ? "on their team" : "only for you two"} · closes in{" "}
          {seconds(Math.max(0, invite.lobbyDeadline - now))}
        </small>
      </span>
      <button type="button" className="friends-btn mint" disabled={busy} onClick={onJoin}>
        Join
      </button>
      <button type="button" className="friends-x" disabled={busy} onClick={onDecline} aria-label="No thanks">
        ✕
      </button>
    </div>
  );
}

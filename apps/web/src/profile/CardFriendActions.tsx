import { Format, Length, Race, type FriendsView, type PlayerCard } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";
import type { FriendLink } from "./cardText.ts";

/**
 * Under another player's card: sign in first, add them as a friend,
 * cancel or accept a request, or invite a friend to a match only for the two
 * of you.
 */
export function CardFriendActions({
  session,
  card,
  name,
  friends,
  link,
  busy,
  onSignIn,
  act,
}: {
  session: Session;
  card: PlayerCard | null | undefined;
  name: string;
  friends: FriendsView | null;
  link: FriendLink | null;
  busy: boolean;
  onSignIn: () => void;
  /** Runs a request: a new list of friends, or the match made by an invite. */
  act: (request: () => Promise<FriendsView | number>) => void;
}) {
  const theirId = card?.playerId ?? 0;
  return (
    <>
      {card && friends?.need === "signin" && (
        <div className="mcard-guest">
          <p>Sign in to add {name} as a friend and invite them to a match.</p>
          <button type="button" className="mcard-save" onClick={onSignIn}>
            Sign in
          </button>
        </div>
      )}
      {card &&
        link === "none" &&
        (card.ranked ? (
          <button
            type="button"
            className="mcard-save"
            disabled={busy}
            onClick={() => act(() => session.server.addFriend({ playerId: theirId }))}
          >
            Add friend
          </button>
        ) : (
          <p className="mcard-cost">This player plays as a guest: they can be friends once they sign in.</p>
        ))}
      {link === "sent" && (
        <div className="mcard-friend">
          <p>Request sent · waiting for {name}</p>
          <button
            type="button"
            className="ranking-link"
            disabled={busy}
            onClick={() => act(() => session.server.dropFriend(theirId))}
          >
            Cancel the request
          </button>
        </div>
      )}
      {link === "received" && (
        <button
          type="button"
          className="mcard-save"
          disabled={busy}
          onClick={() => act(() => session.server.acceptFriend(theirId))}
        >
          Accept their friend request
        </button>
      )}
      {link === "friend" && (
        <div className="mcard-friend">
          {/* A short 1 vs 1 (Length.Short) as Crystal Growers, open at every level: the race changes in the lobby. */}
          <button
            type="button"
            className="mcard-save"
            disabled={busy}
            onClick={() => act(() => session.server.inviteFriend(theirId, Format.Duel, Length.Short, Race.Gnome))}
          >
            Invite to a 1 vs 1
          </button>
          <p>✓ Friends · you choose your race in the lobby</p>
          <button
            type="button"
            className="ranking-link"
            disabled={busy}
            onClick={() => act(() => session.server.dropFriend(theirId))}
          >
            Remove from friends
          </button>
        </div>
      )}
    </>
  );
}

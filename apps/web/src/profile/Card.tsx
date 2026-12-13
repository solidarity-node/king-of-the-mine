import { useEffect, useState } from "react";
import { messageOf, type FriendsView, type PlayerCard, type PlayerLook } from "@kingofthemine/core";
import { avatarIndex } from "../ui/Avatar.tsx";
import { useCaveColors } from "../ui/CaveScene.tsx";
import { playerPage } from "../lib/chainLinks.ts";
import type { Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { CardBack } from "./CardBack.tsx";
import { CardFriendActions } from "./CardFriendActions.tsx";
import { CardFront } from "./CardFront.tsx";
import { cardName, friendLink } from "./cardText.ts";
import { useProfile } from "./useProfile.ts";
import { useCardEditor } from "./useCardEditor.ts";
import { count } from "../lib/names.ts";

// The miner's card: a player's avatar in the frame
// of their level, their name on a gold ribbon, title, experience, ratings and
// wins. A player who signed in turns their card over to choose an avatar and
// a name, then saves both on Gno.land (useCardEditor.ts). Tapping a player in
// the ranking shows their card, without the back, and a button to add them as
// a friend, answer their request, or invite them to a match only for the two
// of you.

export function CardScreen({
  session,
  playerId,
  onBack,
  onSignIn,
  onSaved,
  onShop,
  onOpen,
}: {
  session: Session;
  /** The player of the chain to show; null for the session's own card. */
  playerId: number | null;
  onBack: () => void;
  onSignIn: () => void;
  onSaved?: (card: PlayerCard) => void;
  /** Opens the nugget shop, from the session's own card. */
  onShop?: () => void;
  /** Opens a match: the one made by inviting this player. */
  onOpen?: (matchId: number) => void;
}) {
  useCaveColors();
  const mine = playerId === null;
  const profile = useProfile(session);
  const facts = useHelpFacts(session.server);
  const [card, setCard] = useState<PlayerCard | null | undefined>(undefined);
  // What the player wears, kept by the game server: a frame, a title, the best medals.
  const [look, setLook] = useState<PlayerLook | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // Friends: where the session's player stands with this one.
  const [friends, setFriends] = useState<FriendsView | null>(null);
  const [friendBusy, setFriendBusy] = useState(false);
  useEffect(() => {
    if (mine) return;
    session.server
      .friends()
      .then(setFriends)
      .catch(() => undefined);
  }, [session, mine]);

  useEffect(() => {
    let alive = true;
    session.server
      .cardAndLook(playerId ?? undefined)
      .then((both) => {
        if (!alive) return;
        setCard(both.card);
        setLook(both.look);
      })
      .catch((failure: unknown) => alive && setFailed(messageOf(failure)));
    return () => {
      alive = false;
    };
  }, [session, playerId]);

  const shown = card ? avatarIndex(card) : 0;
  const level = card?.level ?? profile?.level ?? 1;
  const canEdit = mine && !!card?.ranked;
  const editor = useCardEditor({
    session,
    card,
    shown,
    onFresh: (fresh) => {
      setCard(fresh);
      onSaved?.(fresh);
    },
    onError: setFailed,
  });
  const { flipped } = editor;

  const name = cardName(card, mine);
  const link = friendLink(friends, card);
  const friendAct = async (request: () => Promise<FriendsView | number>) => {
    setFriendBusy(true);
    setFailed(null);
    try {
      const out = await request();
      if (typeof out === "number") onOpen?.(out);
      else setFriends(out);
    } catch (failure) {
      setFailed(messageOf(failure));
    } finally {
      setFriendBusy(false);
    }
  };

  return (
    <div className="mcard-screen">
      <header className="mcard-bar">
        <button type="button" className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>{mine ? "Your card" : name}</h1>
      </header>

      {card === undefined && !failed && <p className="center">Reading the card on chain…</p>}
      {card !== undefined && (
        <div className="mcard-wrap">
          <div className={`mcard-flip ${flipped ? "flipped" : ""}`}>
            <CardFront
              card={card}
              look={look}
              name={name}
              level={level}
              avatar={shown}
              hidden={flipped}
              startingRating={facts?.startingRating ?? null}
            />
            {canEdit && (
              <CardBack
                flipped={flipped}
                level={level}
                profile={profile}
                draftAvatar={editor.draftAvatar}
                onAvatar={editor.setDraftAvatar}
                draftName={editor.draftName}
                onName={editor.setDraftName}
                hasName={!!card?.name}
                nameRule={facts?.names ?? null}
                nameChanged={editor.nameChanged}
                check={editor.check}
                ready={editor.ready}
                step={editor.step}
                onSave={() => void editor.save()}
                onCancel={() => editor.setFlipped(false)}
              />
            )}
          </div>
        </div>
      )}

      <div className="mcard-under">
        {failed && <p className="error banner">{failed}</p>}
        {editor.saved !== null && (
          <p className="mcard-saved" aria-live="polite">
            Saved on chain ✓ block {count(editor.saved)} ·{" "}
            <a href={card ? playerPage(card.playerId) : "#"} target="_blank" rel="noreferrer">
              see it ↗
            </a>
          </p>
        )}
        {mine &&
          card !== undefined &&
          !flipped &&
          (canEdit ? (
            <button type="button" className="mcard-edit" onClick={editor.edit}>
              Edit card
            </button>
          ) : (
            <div className="mcard-guest">
              <p>Your name and avatar are kept on Gno.land, with your level and rating. Sign in to choose them.</p>
              <button type="button" className="mcard-save" onClick={onSignIn}>
                Sign in
              </button>
            </div>
          ))}
        {!mine && (
          <CardFriendActions
            session={session}
            card={card}
            name={name}
            friends={friends}
            link={link}
            busy={friendBusy}
            onSignIn={onSignIn}
            act={(request) => void friendAct(request)}
          />
        )}
        {mine && onShop && (
          <button type="button" className="mcard-edit mcard-shop" onClick={onShop}>
            Frames, titles and card backgrounds in the shop
          </button>
        )}
      </div>
    </div>
  );
}

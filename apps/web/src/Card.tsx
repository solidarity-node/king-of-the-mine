import { useEffect, useState } from "react";
import { Format, Length, Race, avatarArt, type FriendsView, type NameCheck, type PlayerCard, type PlayerLook, type RealmCall } from "@clickerwars/core";
import { Avatar, avatarIndex } from "./Avatar.tsx";
import { useCaveColors } from "./CaveScene.tsx";
import { config } from "./config.ts";
import { Medal, frameClass } from "./Looks.tsx";
import { useProfile } from "./Progress.tsx";
import { signerOf, type Session } from "./session.ts";

// The miner's card (option A of
// public/mockups/profile.html): a player's avatar in the frame of their
// level, their name on a gold ribbon, title, experience, ratings and wins.
// A player who signed in turns their card over to choose an avatar and a
// name, then saves both on Gno.land in one transaction signed by the key of
// this device: SetName in r/players, SetAvatar in clickerwars/v1. The server
// sends the key the GNOT it costs. Tapping a player in the ranking shows
// their card, without the back, and a button to add them as a friend, answer
// their request, or invite them to a match only for the two of you.

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
/** The chain's refusals, as a sentence: "players: this name is taken" → "This name is taken". */
const plain = (s: string) => {
  const t = s.replace(/^.*?(players|clickerwars): /, "");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
const number = (n: number) => n.toLocaleString("en-US");
/** The page of a player on gnoweb. */
export const playerPage = (id: number) => `${config.gnowebUrl}${config.gamePath.replace(/^gno\.land/, "")}:player/${id}`;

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
  const [card, setCard] = useState<PlayerCard | null | undefined>(undefined);
  // What the player wears, kept by the game server: a frame, a title, the best medals.
  const [look, setLook] = useState<PlayerLook | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [flipped, setFlipped] = useState(false);
  const [draftAvatar, setDraftAvatar] = useState(0);
  const [draftName, setDraftName] = useState("");
  const [check, setCheck] = useState<NameCheck | null>(null);
  const [step, setStep] = useState<string | null>(null);
  const [saved, setSaved] = useState<number | null>(null);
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
      .then((c) => {
        if (!alive) return;
        setCard(c.card);
        setLook(c.look);
      })
      .catch((e: unknown) => alive && setFailed(message(e)));
    return () => {
      alive = false;
    };
  }, [session, playerId]);

  // The name is checked on the chain, through the server, once typing stops.
  useEffect(() => {
    if (!flipped || !card) return;
    if (draftName === card.name) return setCheck({ ok: true, reason: "" });
    setCheck(null);
    const timer = setTimeout(() => {
      session.server
        .checkName(draftName)
        .then(setCheck)
        .catch(() => setCheck({ ok: false, reason: "The name cannot be checked right now" }));
    }, 350);
    return () => clearTimeout(timer);
  }, [session, flipped, card, draftName]);

  const shown = card ? avatarIndex(card) : 0;
  const level = card?.level ?? profile?.level ?? 1;
  const canEdit = mine && !!card?.ranked;

  const edit = () => {
    if (!card) return;
    setDraftAvatar(shown);
    setDraftName(card.name);
    setSaved(null);
    setFailed(null);
    setFlipped(true);
  };

  const nameChanged = !!card && draftName !== card.name;
  const avatarChanged = !!card && draftAvatar !== card.avatar && !(card.avatar < 0 && draftAvatar === shown);
  const ready = !step && (nameChanged || avatarChanged) && (!nameChanged || check?.ok === true);

  const save = async () => {
    if (!card || !ready) return;
    setFailed(null);
    const calls: RealmCall[] = [];
    if (nameChanged) calls.push({ pkgPath: config.playersPath, func: "SetName", args: [draftName] });
    if (avatarChanged) calls.push({ func: "SetAvatar", args: [String(draftAvatar)] });
    try {
      setStep("Getting the GNOT for the fee…");
      await session.server.fundCard();
      setStep("Signing with your game key, waiting for the block…");
      const signer = await signerOf(session);
      const res = await signer.callMany(config.gamePath, calls);
      const fresh = await session.server.card(undefined, true);
      if (fresh) {
        setCard(fresh);
        onSaved?.(fresh);
      }
      setSaved(res.height);
      setFlipped(false);
    } catch (e) {
      setFailed(plain(message(e)));
    } finally {
      setStep(null);
    }
  };

  const name = card?.name || (mine && !card?.ranked ? "Guest" : card?.playerId ? `Player #${card.playerId}` : card ? "Player" : "…");
  const theirId = card?.playerId ?? 0;
  const link = !friends || friends.need || !card
    ? null
    : friends.friends.some((f) => f.playerId === theirId)
      ? "friend"
      : friends.sent.some((f) => f.playerId === theirId)
        ? "sent"
        : friends.received.some((f) => f.playerId === theirId)
          ? "received"
          : "none";
  const friendAct = async (fn: () => Promise<FriendsView | number>) => {
    setFriendBusy(true);
    setFailed(null);
    try {
      const out = await fn();
      if (typeof out === "number") onOpen?.(out);
      else setFriends(out);
    } catch (e) {
      setFailed(message(e));
    } finally {
      setFriendBusy(false);
    }
  };
  const rating = (f: number) => (card ? number(card.ratings[f] ?? 1000) : "1,000");
  const rank = (b: number) => (card && card.ranks[b]! > 0 ? `#${card.ranks[b]}` : "unranked");

  return (
    <div className="mcard-screen">
      <header className="mcard-bar">
        <button className="mcard-back" onClick={onBack} aria-label="Back">
          ‹
        </button>
        <h1>{mine ? "Your card" : name}</h1>
      </header>

      {card === undefined && !failed && <p className="center">Reading the card on chain…</p>}
      {card !== undefined && (
        <div className="mcard-wrap">
          <div className={`mcard-flip ${flipped ? "flipped" : ""}`}>
            <section className={`mcard-face mcard-front ${look?.background ? `bg-${look.background}` : ""}`} aria-hidden={flipped}>
              <span className={`mcard-ring ${look?.frame ? frameClass(look.frame) : (card?.frame ?? "")}`}>
                <Avatar index={shown} size={112} />
              </span>
              <p className="mcard-name">{name}</p>
              <span className="mcard-title">
                <span className={`ranking-level ${card?.frame ?? ""}`}>Lv {level}</span> {card?.title}
                {look?.title ? (
                  <>
                    {card?.title ? " · " : " "}
                    <em>{look.title}</em>
                  </>
                ) : null}
              </span>
              {look && look.badges.length > 0 && (
                <div className="mcard-badges" aria-label={`Best medals: ${look.badges.map((b) => b.name).join(", ")}`}>
                  {look.badges.map((b) => (
                    <Medal key={b.name} art={b.art} tier={b.tier} size={46} />
                  ))}
                  <small>
                    {look.medals} of {look.allMedals} medals
                  </small>
                </div>
              )}
              <span className="mcard-xp" aria-hidden="true">
                <span style={{ width: `${Math.min(100, ((card?.levelXp ?? 0) / Math.max(1, card?.nextLevelXp ?? 50)) * 100)}%` }} />
              </span>
              <span className="mcard-xptext">
                {number(card?.levelXp ?? 0)} / {number(card?.nextLevelXp ?? 50)} XP to level {level + 1}
              </span>
              <div className="mcard-stats">
                <div>
                  <b>{rating(0)}</b>
                  <small>1v1 · {rank(0)}</small>
                </div>
                <div>
                  <b>{rating(1)}</b>
                  <small>2v2 · {rank(1)}</small>
                </div>
                <div>
                  <b>{card?.wins ?? 0}</b>
                  <small>wins of {card?.matches ?? 0}</small>
                </div>
              </div>
              {card && card.since > 0 && (
                <p className="mcard-chain">
                  Player #{card.playerId} on Gno.land since {new Date(card.since * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })} ·{" "}
                  <a href={playerPage(card.playerId)} target="_blank" rel="noreferrer">
                    see it ↗
                  </a>
                </p>
              )}
            </section>

            {canEdit && (
              <section className="mcard-face mcard-back-face" aria-hidden={!flipped}>
                <h2>Your avatar</h2>
                <div className="mcard-avatars" role="radiogroup" aria-label="Avatar">
                  {avatarArt.map((a, i) => {
                    const need = profile?.avatarLevels[i] ?? 1;
                    const locked = level < need;
                    return (
                      <button
                        key={i}
                        role="radio"
                        aria-checked={draftAvatar === i}
                        aria-disabled={locked}
                        className={`mcard-av ${draftAvatar === i ? "on" : ""} ${locked ? "locked" : ""}`}
                        onClick={() => !locked && setDraftAvatar(i)}
                        tabIndex={flipped ? 0 : -1}
                      >
                        <Avatar index={i} size={44} />
                        <small>{locked ? `🔒 Lv ${need}` : a.name}</small>
                      </button>
                    );
                  })}
                </div>
                <label className="mcard-field">
                  <span>Your name</span>
                  <input
                    value={draftName}
                    maxLength={16}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder="3 to 16: a-z, 0-9, _"
                    onChange={(e) => setDraftName(e.target.value.toLowerCase())}
                    tabIndex={flipped ? 0 : -1}
                  />
                  <small className={`mcard-check ${check?.ok ? (nameChanged ? "good" : "") : check ? "bad" : ""}`} aria-live="polite">
                    {!nameChanged ? (draftName ? "Your name now" : "No name yet") : !check ? "Checking…" : check.ok ? "✓ Available" : check.reason}
                  </small>
                </label>
                <p className="mcard-warn">Public and permanent on the chain, even after you change it: don't use your real name.</p>
                <button className="mcard-save" disabled={!ready} onClick={() => void save()} tabIndex={flipped ? 0 : -1}>
                  {step ?? "Save on chain"}
                </button>
                <p className="mcard-cost">One transaction, signed by your game key. The game sends your key the GNOT it costs.</p>
                <button className="ranking-link mcard-cancel" disabled={!!step} onClick={() => setFlipped(false)} tabIndex={flipped ? 0 : -1}>
                  Cancel
                </button>
              </section>
            )}
          </div>
        </div>
      )}

      <div className="mcard-under">
        {failed && <p className="error banner">{failed}</p>}
        {saved !== null && (
          <p className="mcard-saved" aria-live="polite">
            Saved on chain ✓ block {number(saved)} ·{" "}
            <a href={card ? playerPage(card.playerId) : "#"} target="_blank" rel="noreferrer">
              see it ↗
            </a>
          </p>
        )}
        {mine && card !== undefined && !flipped &&
          (canEdit ? (
            <button className="mcard-edit" onClick={edit}>
              Edit card
            </button>
          ) : (
            <div className="mcard-guest">
              <p>Your name and avatar are kept on Gno.land, with your level and rating. Sign in to choose them.</p>
              <button className="mcard-save" onClick={onSignIn}>
                Sign in
              </button>
            </div>
          ))}
        {!mine && card && friends?.need === "signin" && (
          <div className="mcard-guest">
            <p>Sign in to add {name} as a friend and invite them to a match.</p>
            <button className="mcard-save" onClick={onSignIn}>
              Sign in
            </button>
          </div>
        )}
        {!mine && card && link === "none" &&
          (card.ranked ? (
            <button className="mcard-save" disabled={friendBusy} onClick={() => void friendAct(() => session.server.addFriend({ playerId: theirId }))}>
              Add friend
            </button>
          ) : (
            <p className="mcard-cost">This player plays as a guest: they can be friends once they sign in.</p>
          ))}
        {!mine && link === "sent" && (
          <div className="mcard-friend">
            <p>Request sent · waiting for {name}</p>
            <button className="ranking-link" disabled={friendBusy} onClick={() => void friendAct(() => session.server.dropFriend(theirId))}>
              Cancel the request
            </button>
          </div>
        )}
        {!mine && link === "received" && (
          <button className="mcard-save" disabled={friendBusy} onClick={() => void friendAct(() => session.server.acceptFriend(theirId))}>
            Accept their friend request
          </button>
        )}
        {!mine && link === "friend" && (
          <div className="mcard-friend">
            {/* A 1 vs 1 of 4 minutes as Crystal Growers, open at every level: the race changes in the lobby. */}
            <button
              className="mcard-save"
              disabled={friendBusy}
              onClick={() => void friendAct(() => session.server.inviteFriend(theirId, Format.Duel, Length.Short, Race.Gnome))}
            >
              Invite to a 1 vs 1
            </button>
            <p>✓ Friends · you choose your race in the lobby</p>
            <button className="ranking-link" disabled={friendBusy} onClick={() => void friendAct(() => session.server.dropFriend(theirId))}>
              Remove from friends
            </button>
          </div>
        )}
        {mine && onShop && (
          <button className="mcard-edit mcard-shop" onClick={onShop}>
            Frames, titles and card backgrounds in the shop
          </button>
        )}
      </div>
    </div>
  );
}

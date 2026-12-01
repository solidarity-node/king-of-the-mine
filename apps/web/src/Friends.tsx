import { useCallback, useEffect, useRef, useState } from "react";
import { Format, type FriendInvite, type FriendView, type FriendsView } from "@clickerwars/core";
import { Avatar, avatarIndex } from "./Avatar.tsx";
import { formatName, lengthName, seconds } from "./names.ts";
import type { Session } from "./session.ts";

// Friends (option A of public/mockups/friends.html,
// chosen on 1 December): a panel of the home page under Online, with your
// friends' faces in a row, green when online and gold in a match; tap one to
// invite them to a match only for you. Requests show in the panel. The
// sheet adds a friend by name, answers the requests, and ranks you among
// your friends. An invite arrives as a gold banner at the top of the home
// page. The server keeps the friends and says who is where; the app only shows it.

export type FriendsTab = "friends" | "requests" | "ranking";

/** The server's refusal, as a sentence: "no player is called x" → "No player is called x." */
const message = (e: unknown) => {
  const t = e instanceof Error ? e.message : String(e);
  return `${t.charAt(0).toUpperCase()}${t.slice(1)}${/[.!?]$/.test(t) ? "" : "."}`;
};
export const friendName = (f: { name: string; playerId: number }) => f.name || `Player #${f.playerId}`;

/** How long ago, in words: "2 min ago", "3 h ago", "yesterday", "5 days ago". */
function ago(s: number): string {
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 2 * 86_400) return "yesterday";
  return `${Math.floor(s / 86_400)} days ago`;
}

/** Where a friend is, in a few words. */
export function whereText(f: FriendView, now: number): string {
  if (f.status === "online") return "Online";
  if (f.status === "match") return `In a match${f.matchEndAt && f.matchEndAt > now ? ` · ${seconds(f.matchEndAt - now)} left` : ""}`;
  return f.seenAt > 0 ? `Seen ${ago(now - f.seenAt)}` : "Offline";
}

/** The friends of the session's player, read every few seconds while the home page is open; asking tells the server they are in the app. */
export function useFriends(session: Session): { view: FriendsView | null; setView: (v: FriendsView) => void } {
  const [view, setView] = useState<FriendsView | null>(null);
  useEffect(() => {
    let alive = true;
    const run = () =>
      session.server
        .friends()
        .then((v) => alive && setView(v))
        .catch(() => undefined);
    run();
    const timer = setInterval(run, 5000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [session]);
  return { view, setView };
}

/** A friend's face: their avatar in a ring, green when online, gold in a match. */
export function FriendFace({ f, size }: { f: FriendView; size: number }) {
  return (
    <span className={`friend-face ${f.status}`} style={{ width: size, height: size }}>
      <Avatar index={avatarIndex(f)} size={size} />
      <i aria-hidden="true" />
    </span>
  );
}

/** The panel of the home page, under Online. */
export function FriendsPanel({
  view,
  now,
  busy,
  onSheet,
  onInvite,
  onAnswer,
  onWatch,
  onCard,
  onSignIn,
}: {
  view: FriendsView | null;
  now: number;
  busy: boolean;
  onSheet: (tab: FriendsTab) => void;
  onInvite: (f: FriendView, format: Format) => void;
  onAnswer: (f: FriendView, accept: boolean) => void;
  onWatch: (matchId: number) => void;
  onCard: (playerId: number) => void;
  onSignIn?: () => void;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const online = view?.friends.filter((f) => f.status !== "offline").length ?? 0;
  const p = view?.friends.find((f) => f.playerId === picked) ?? view?.friends[0] ?? null;
  const request = view?.received[0] ?? null;
  const place = view?.me ? rankOf(view, "1v1") : null;

  return (
    <section className="home-mode friends" aria-label="Friends">
      <div className="home-mode-head">
        <h2>Friends</h2>
        {view && !view.need && <small className={online > 0 ? "on" : ""}>{online > 0 ? `${online} online` : `${view.friends.length} ${view.friends.length === 1 ? "friend" : "friends"}`}</small>}
      </div>

      {view?.need === "match" ? (
        <div className="friends-empty">
          <p>Play one match first: then Gno.land knows you, and you can add friends and invite them.</p>
        </div>
      ) : view?.need === "signin" ? (
        <div className="friends-empty">
          <p>Sign in to add friends, see when they play, and invite them to a match only for you.</p>
          {onSignIn && (
            <button className="friends-btn gold" onClick={onSignIn}>
              Sign in
            </button>
          )}
        </div>
      ) : (
        <>
          {request && (
            <div className="friends-request">
              <FriendFace f={request} size={34} />
              <span className="friends-request-text">
                <b>{friendName(request)}</b> wants to be friends
                {view!.received.length > 1 && (
                  <button className="friends-link" onClick={() => onSheet("requests")}>
                    +{view!.received.length - 1} more
                  </button>
                )}
              </span>
              <button className="friends-btn mint" disabled={busy} onClick={() => onAnswer(request, true)}>
                Accept
              </button>
              <button className="friends-btn ghost" disabled={busy} onClick={() => onAnswer(request, false)} aria-label={`Decline ${friendName(request)}`}>
                ✕
              </button>
            </div>
          )}

          <div className="friends-strip">
            <button className="friends-tok add" onClick={() => onSheet("friends")} aria-label="Add a friend">
              <span className="friends-plus" aria-hidden="true">
                +
              </span>
              <span className="friends-nm">Add</span>
            </button>
            {view?.friends.map((f) => (
              <button key={f.playerId} className={`friends-tok ${p?.playerId === f.playerId ? "on" : ""}`} aria-pressed={p?.playerId === f.playerId} onClick={() => setPicked(f.playerId)}>
                <FriendFace f={f} size={50} />
                <span className="friends-nm">{friendName(f)}</span>
              </button>
            ))}
          </div>

          {!view && <p className="friends-note">Looking for your friends…</p>}
          {view && view.friends.length === 0 && <p className="friends-note">Add a friend by their name, or from their card in the ranking. They accept, and you can invite them.</p>}

          {p && (
            <>
              <div className="friends-picked">
                <FriendFace f={p} size={38} />
                <span className="friends-picked-text">
                  <b>{friendName(p)}</b>
                  <small>
                    Lv {p.level} · {whereText(p, now)}
                  </small>
                </span>
              </div>
              <div className="friends-acts">
                {p.status === "online" && (
                  <>
                    <button className="friends-btn gold" disabled={busy} onClick={() => onInvite(p, Format.Duel)}>
                      Invite 1 vs 1
                    </button>
                    <button className="friends-btn gold" disabled={busy} onClick={() => onInvite(p, Format.Teams)}>
                      Team up 2 vs 2
                    </button>
                  </>
                )}
                {p.status === "match" && p.matchId && (
                  <button className="friends-btn ghost" onClick={() => onWatch(p.matchId!)}>
                    Watch their match
                  </button>
                )}
                {p.status === "offline" && <small className="friends-later">Invite them when they're online</small>}
                <button className="friends-btn ghost" onClick={() => onCard(p.playerId)}>
                  Card
                </button>
              </div>
            </>
          )}

          {view && view.friends.length > 0 && place && (
            <button className="friends-link wide" onClick={() => onSheet("ranking")}>
              Ranking of friends · you're {ordinal(place.rank)} of {place.of} ›
            </button>
          )}
        </>
      )}
    </section>
  );
}

/** "1st", "2nd", "3rd", "4th"… */
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")}`;

type Board = "1v1" | "2v2" | "level";
const valueOf = (f: FriendView, b: Board) => (b === "level" ? f.level : (f.ratings[b === "1v1" ? 0 : 1] ?? 1000));

/** You and your friends, best first, on one board. */
function rankingOf(view: FriendsView, b: Board): Array<FriendView & { you: boolean }> {
  const all = [...view.friends.map((f) => ({ ...f, you: false })), ...(view.me ? [{ ...view.me, you: true }] : [])];
  return all.sort((x, y) => valueOf(y, b) - valueOf(x, b) || Number(y.you) - Number(x.you));
}

function rankOf(view: FriendsView, b: Board): { rank: number; of: number } {
  const list = rankingOf(view, b);
  return { rank: list.findIndex((f) => f.you) + 1, of: list.length };
}

/** The friends sheet: add by name, then your friends, the requests, and the ranking among friends. */
export function FriendsSheet({
  session,
  view,
  onView,
  tab,
  onTab,
  now,
  busy,
  onInvite,
  onWatch,
  onCard,
}: {
  session: Session;
  view: FriendsView | null;
  onView: (v: FriendsView) => void;
  tab: FriendsTab;
  onTab: (t: FriendsTab) => void;
  now: number;
  busy: boolean;
  onInvite: (f: FriendView, format: Format) => void;
  onWatch: (matchId: number) => void;
  onCard: (playerId: number) => void;
}) {
  const [name, setName] = useState("");
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const [working, setWorking] = useState(false);
  const [board, setBoard] = useState<Board>("1v1");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (tab === "friends" && view && !view.need) input.current?.focus({ preventScroll: true });
  }, [tab, view?.need]); // eslint-disable-line react-hooks/exhaustive-deps

  const act = useCallback(
    async (fn: () => Promise<FriendsView>, done?: string) => {
      setWorking(true);
      setNote(null);
      try {
        onView(await fn());
        if (done) setNote({ ok: true, text: done });
      } catch (e) {
        setNote({ ok: false, text: message(e) });
      } finally {
        setWorking(false);
      }
    },
    [onView],
  );

  if (!view) return <p className="hint">Looking for your friends…</p>;
  if (view.need === "signin") return <p className="hint">Sign in to add friends: guests cannot be found.</p>;
  if (view.need === "match") return <p className="hint">Play one match first: then Gno.land knows you, and you can add friends.</p>;

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    const n = name.trim().toLowerCase();
    if (!/^[a-z0-9_]{3,16}$/.test(n)) return setNote({ ok: false, text: "A name has 3 to 16 letters, numbers or _." });
    void act(async () => {
      const v = await session.server.addFriend({ name: n });
      setName("");
      return v;
    }, `Request sent to ${n}. They see it next time they open the app.`);
  };
  const row = (f: FriendView, buttons: React.ReactNode, sub?: string) => (
    <div key={f.playerId} className="arow friend-row">
      <button className="friend-row-who" onClick={() => onCard(f.playerId)} aria-label={`${friendName(f)}'s card`}>
        <FriendFace f={f} size={40} />
      </button>
      <span className="arow-text">
        <b>{friendName(f)}</b>
        <small className={f.status}>{sub ?? `Lv ${f.level} · ${whereText(f, now)}`}</small>
      </span>
      <span className="arow-buttons">{buttons}</span>
    </div>
  );
  const on = view.friends.filter((f) => f.status !== "offline");
  const off = view.friends.filter((f) => f.status === "offline");
  const friendButton = (f: FriendView) =>
    f.status === "online" ? (
      <button className="buy primary" disabled={busy} onClick={() => onInvite(f, Format.Duel)}>
        Invite
      </button>
    ) : f.status === "match" && f.matchId ? (
      <button className="buy off" onClick={() => onWatch(f.matchId!)}>
        Watch
      </button>
    ) : null;

  return (
    <div className="home-sheet friends-sheet">
      <div className="home-chips friends-tabs" role="tablist">
        {(
          [
            ["friends", "Friends"],
            ["requests", "Requests"],
            ["ranking", "Ranking"],
          ] as const
        ).map(([k, label]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => onTab(k)}>
            {label}
            {k === "requests" && view.received.length > 0 && <span className="friends-count">{view.received.length}</span>}
          </button>
        ))}
      </div>

      {note && <p className={`friends-note ${note.ok ? "good" : "bad"}`}>{note.text}</p>}

      {tab === "friends" && (
        <>
          <form className="friends-add" onSubmit={add}>
            <input
              ref={input}
              value={name}
              maxLength={16}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="Add a friend by name"
              aria-label="Friend's name"
              onChange={(e) => setName(e.target.value.toLowerCase())}
            />
            <button className="buy primary" type="submit" disabled={working || name.trim().length < 3}>
              {working ? "…" : "Add"}
            </button>
          </form>
          {!view.me?.name && <p className="hint">You have no name yet: choose one on your card, so friends can find you.</p>}
          {view.friends.length === 0 && <p className="hint">No friend yet. Add one by their exact name, or from their card in the ranking.</p>}
          {on.length > 0 && <p className="arows-title">Online · {on.length}</p>}
          <div className="arows">{on.map((f) => row(f, friendButton(f)))}</div>
          {off.length > 0 && <p className="arows-title">Offline · {off.length}</p>}
          <div className="arows">{off.map((f) => row(f, friendButton(f)))}</div>
          <p className="hint">
            {view.friends.length} of {view.maxFriends} friends. Kept by the game server, never on chain.
          </p>
        </>
      )}

      {tab === "requests" && (
        <>
          {view.received.length === 0 && view.sent.length === 0 && (
            <p className="hint">{view.me?.name ? `No request right now. Tell your friends your name: ${view.me.name}` : "No request right now. Choose a name on your card, so friends can find you."}</p>
          )}
          {view.received.length > 0 && <p className="arows-title">For you</p>}
          <div className="arows">
            {view.received.map((f) =>
              row(
                f,
                <>
                  <button className="buy" disabled={working} onClick={() => void act(() => session.server.acceptFriend(f.playerId), `You and ${friendName(f)} are friends.`)}>
                    Accept
                  </button>
                  <button className="buy off" disabled={working} onClick={() => void act(() => session.server.dropFriend(f.playerId))}>
                    Decline
                  </button>
                </>,
                `Lv ${f.level} · asked ${ago(Math.max(60, now - f.since))}`,
              ),
            )}
          </div>
          {view.sent.length > 0 && <p className="arows-title">Sent by you</p>}
          <div className="arows">
            {view.sent.map((f) =>
              row(
                f,
                <button className="buy off" disabled={working} onClick={() => void act(() => session.server.dropFriend(f.playerId))}>
                  Cancel
                </button>,
                "Waiting for an answer",
              ),
            )}
          </div>
        </>
      )}

      {tab === "ranking" && (
        <>
          <div className="home-chips" role="radiogroup" aria-label="Board">
            {(
              [
                ["1v1", "1 vs 1"],
                ["2v2", "2 vs 2"],
                ["level", "Level"],
              ] as const
            ).map(([b, label]) => (
              <button key={b} role="radio" aria-checked={board === b} className={board === b ? "on" : ""} onClick={() => setBoard(b)}>
                {label}
              </button>
            ))}
          </div>
          <div className="arows friends-ranking">
            {rankingOf(view, board).map((f, i) => (
              <div key={f.playerId} className={`arow friend-row ${f.you ? "best" : ""}`}>
                <span className="friends-rank">{i + 1}</span>
                <span className="arow-text">
                  <b>{f.you ? `${friendName(f)} (you)` : friendName(f)}</b>
                  <small className={f.status}>{f.you ? `Lv ${f.level}` : `Lv ${f.level} · ${whereText(f, now)}`}</small>
                </span>
                <b className="friends-score">{board === "level" ? `Lv ${f.level}` : valueOf(f, board).toLocaleString("en-US")}</b>
              </div>
            ))}
          </div>
          {view.friends.length === 0 && <p className="hint">Add friends to rank yourself among them.</p>}
        </>
      )}
    </div>
  );
}

/** An invite to a match only for friends, at the top of the home page. */
export function InviteBanner({ invite, now, busy, onJoin, onDecline }: { invite: FriendInvite; now: number; busy: boolean; onJoin: () => void; onDecline: () => void }) {
  return (
    <div className="friends-invite" role="status">
      <span className="friends-invite-text">
        <b>{invite.fromName} invites you</b>
        <small>
          {formatName(invite.format)}, {lengthName(invite.length)} · {invite.format === Format.Teams ? "on their team" : "only for you two"} · closes in {seconds(Math.max(0, invite.lobbyDeadline - now))}
        </small>
      </span>
      <button className="friends-btn mint" disabled={busy} onClick={onJoin}>
        Join
      </button>
      <button className="friends-x" disabled={busy} onClick={onDecline} aria-label="No thanks">
        ✕
      </button>
    </div>
  );
}

import { useCallback, useEffect, useRef, useState } from "react";
import { Format, type FriendView, type FriendsView } from "@kingofthemine/core";
import { nameProblem, playerName } from "../lib/names.ts";
import type { Session } from "../lib/session.ts";
import { useHelpFacts } from "../lib/useHelpFacts.ts";
import { FriendFace, type FriendsTab } from "./Friends.tsx";
import { ago, type Board, boardScore, rankingOf, refusalSentence, whereText } from "./friendsText.ts";

// The friends sheet: add a friend by name, then your
// friends, the requests, and the ranking among friends.

type Note = { ok: boolean; text: string };
/** Runs a request that returns the fresh friends; `done` is the note to show when it succeeds. */
type FriendAct = (request: () => Promise<FriendsView>, done?: string) => void;

const tabs = [
  ["friends", "Friends"],
  ["requests", "Requests"],
  ["ranking", "Ranking"],
] as const;

const boards = [
  ["1v1", "1 vs 1"],
  ["2v2", "2 vs 2"],
  ["level", "Level"],
] as const;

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
  onView: (view: FriendsView) => void;
  tab: FriendsTab;
  onTab: (tab: FriendsTab) => void;
  now: number;
  busy: boolean;
  onInvite: (friend: FriendView, format: Format) => void;
  /** Opens a friend's match, to watch it from their side. */
  onWatch: (matchId: number, playerId: number) => void;
  onCard: (playerId: number) => void;
}) {
  // The field, the note and the board stay while the tabs change.
  const [name, setName] = useState("");
  const [note, setNote] = useState<Note | null>(null);
  const [working, setWorking] = useState(false);
  const [board, setBoard] = useState<Board>("1v1");
  const input = useRef<HTMLInputElement>(null);
  // The field takes the focus when the tab, the need or the first read changes, not at each read of the
  // friends (a new view every 5 s), which would steal it back.
  const loaded = view !== null;
  const need = view?.need;
  useEffect(() => {
    if (tab === "friends" && loaded && !need) input.current?.focus({ preventScroll: true });
  }, [tab, loaded, need]);

  const act = useCallback(
    async (request: () => Promise<FriendsView>, done?: string) => {
      setWorking(true);
      setNote(null);
      try {
        onView(await request());
        if (done) setNote({ ok: true, text: done });
      } catch (failure) {
        setNote({ ok: false, text: refusalSentence(failure) });
      } finally {
        setWorking(false);
      }
    },
    [onView],
  );
  const run: FriendAct = (request, done) => void act(request, done);

  if (!view) return <p className="hint">Looking for your friends…</p>;
  if (view.need === "signin") return <p className="hint">Sign in to add friends: guests cannot be found.</p>;
  if (view.need === "match")
    return <p className="hint">Play one match first: then Gno.land knows you, and you can add friends.</p>;

  return (
    <div className="home-sheet friends-sheet">
      <div className="home-chips friends-tabs" role="tablist">
        {tabs.map(([key, label]) => (
          <button
            type="button"
            key={key}
            role="tab"
            aria-selected={tab === key}
            className={tab === key ? "on" : ""}
            onClick={() => onTab(key)}
          >
            {label}
            {key === "requests" && view.received.length > 0 && (
              <span className="friends-count">{view.received.length}</span>
            )}
          </button>
        ))}
      </div>

      {note && <p className={`friends-note ${note.ok ? "good" : "bad"}`}>{note.text}</p>}

      {tab === "friends" && (
        <FriendsTabRows
          session={session}
          view={view}
          name={name}
          onName={setName}
          inputRef={input}
          now={now}
          busy={busy}
          working={working}
          run={run}
          onNote={setNote}
          onInvite={onInvite}
          onWatch={onWatch}
          onCard={onCard}
        />
      )}
      {tab === "requests" && (
        <RequestsTab session={session} view={view} now={now} working={working} run={run} onCard={onCard} />
      )}
      {tab === "ranking" && <RankingTab view={view} now={now} board={board} onBoard={setBoard} />}
    </div>
  );
}

/** A friend in a list: their face opens their card, then their name, a line, and the buttons. */
function FriendRow({
  friend,
  now,
  sub,
  onCard,
  children,
}: {
  friend: FriendView;
  now: number;
  /** The line under the name; where the friend is, by default. */
  sub?: string;
  onCard: (playerId: number) => void;
  children: React.ReactNode;
}) {
  return (
    <div className="arow friend-row">
      <button
        type="button"
        className="friend-row-who"
        onClick={() => onCard(friend.playerId)}
        aria-label={`${playerName(friend)}'s card`}
      >
        <FriendFace friend={friend} size={40} />
      </button>
      <span className="arow-text">
        <b>{playerName(friend)}</b>
        <small className={friend.status}>{sub ?? `Lv ${friend.level} · ${whereText(friend, now)}`}</small>
      </span>
      <span className="arow-buttons">{children}</span>
    </div>
  );
}

/** The Friends tab: the field to add one by name, then the friends online and offline. */
function FriendsTabRows({
  session,
  view,
  name,
  onName,
  inputRef,
  now,
  busy,
  working,
  run,
  onNote,
  onInvite,
  onWatch,
  onCard,
}: {
  session: Session;
  view: FriendsView;
  name: string;
  onName: (name: string) => void;
  inputRef: React.RefObject<HTMLInputElement | null>;
  now: number;
  busy: boolean;
  working: boolean;
  run: FriendAct;
  onNote: (note: Note) => void;
  onInvite: (friend: FriendView, format: Format) => void;
  /** Opens a friend's match, to watch it from their side. */
  onWatch: (matchId: number, playerId: number) => void;
  onCard: (playerId: number) => void;
}) {
  const facts = useHelpFacts(session.server);
  const add = (event: React.FormEvent) => {
    event.preventDefault();
    const wanted = name.trim().toLowerCase();
    // The server's rule of names; until it is read, the server's refusal says it.
    const problem = facts ? nameProblem(wanted, facts.names) : null;
    if (problem) return onNote({ ok: false, text: problem });
    run(async () => {
      const fresh = await session.server.addFriend({ name: wanted });
      onName("");
      return fresh;
    }, `Request sent to ${wanted}. They see it next time they open the app.`);
  };
  /** Invite a friend online; watch the match of one who plays. */
  const friendButton = (friend: FriendView) => {
    if (friend.status === "online")
      return (
        <button type="button" className="buy primary" disabled={busy} onClick={() => onInvite(friend, Format.Duel)}>
          Invite
        </button>
      );
    const { matchId } = friend;
    if (friend.status === "match" && matchId)
      return (
        <button type="button" className="buy off" onClick={() => onWatch(matchId, friend.playerId)}>
          Watch
        </button>
      );
    return null;
  };
  const rows = (list: FriendView[]) =>
    list.map((friend) => (
      <FriendRow key={friend.playerId} friend={friend} now={now} onCard={onCard}>
        {friendButton(friend)}
      </FriendRow>
    ));
  const on = view.friends.filter((friend) => friend.status !== "offline");
  const off = view.friends.filter((friend) => friend.status === "offline");

  return (
    <>
      <form className="friends-add" onSubmit={add}>
        <input
          ref={inputRef}
          value={name}
          maxLength={facts?.names.max}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          placeholder="Add a friend by name"
          aria-label="Friend's name"
          onChange={(event) => onName(event.target.value.toLowerCase())}
        />
        <button className="buy primary" type="submit" disabled={working || name.trim().length < 3}>
          {working ? "…" : "Add"}
        </button>
      </form>
      {!view.me?.name && (
        <p className="hint">You have no name yet: choose one on your card, so friends can find you.</p>
      )}
      {view.friends.length === 0 && (
        <p className="hint">No friend yet. Add one by their exact name, or from their card in the ranking.</p>
      )}
      {on.length > 0 && <p className="arows-title">Online · {on.length}</p>}
      <div className="arows">{rows(on)}</div>
      {off.length > 0 && <p className="arows-title">Offline · {off.length}</p>}
      <div className="arows">{rows(off)}</div>
      <p className="hint">
        {view.friends.length} of {view.maxFriends} friends. Kept by the game server, never on chain.
      </p>
    </>
  );
}

/** The Requests tab: the requests for you, to accept or decline, and yours, to cancel. */
function RequestsTab({
  session,
  view,
  now,
  working,
  run,
  onCard,
}: {
  session: Session;
  view: FriendsView;
  now: number;
  working: boolean;
  run: FriendAct;
  onCard: (playerId: number) => void;
}) {
  return (
    <>
      {view.received.length === 0 && view.sent.length === 0 && (
        <p className="hint">
          {view.me?.name
            ? `No request right now. Tell your friends your name: ${view.me.name}`
            : "No request right now. Choose a name on your card, so friends can find you."}
        </p>
      )}
      {view.received.length > 0 && <p className="arows-title">For you</p>}
      <div className="arows">
        {view.received.map((friend) => (
          <FriendRow
            key={friend.playerId}
            friend={friend}
            now={now}
            sub={`Lv ${friend.level} · asked ${ago(Math.max(60, now - friend.since))}`}
            onCard={onCard}
          >
            <button
              type="button"
              className="buy"
              disabled={working}
              onClick={() =>
                run(() => session.server.acceptFriend(friend.playerId), `You and ${playerName(friend)} are friends.`)
              }
            >
              Accept
            </button>
            <button
              type="button"
              className="buy off"
              disabled={working}
              onClick={() => run(() => session.server.dropFriend(friend.playerId))}
            >
              Decline
            </button>
          </FriendRow>
        ))}
      </div>
      {view.sent.length > 0 && <p className="arows-title">Sent by you</p>}
      <div className="arows">
        {view.sent.map((friend) => (
          <FriendRow key={friend.playerId} friend={friend} now={now} sub="Waiting for an answer" onCard={onCard}>
            <button
              type="button"
              className="buy off"
              disabled={working}
              onClick={() => run(() => session.server.dropFriend(friend.playerId))}
            >
              Cancel
            </button>
          </FriendRow>
        ))}
      </div>
    </>
  );
}

/** The Ranking tab: you and your friends on one of three boards. */
function RankingTab({
  view,
  now,
  board,
  onBoard,
}: {
  view: FriendsView;
  now: number;
  board: Board;
  onBoard: (board: Board) => void;
}) {
  return (
    <>
      <div className="home-chips" role="radiogroup" aria-label="Board">
        {boards.map(([key, label]) => (
          <button
            type="button"
            key={key}
            role="radio"
            aria-checked={board === key}
            className={board === key ? "on" : ""}
            onClick={() => onBoard(key)}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="arows friends-ranking">
        {rankingOf(view, board).map((friend, i) => (
          <div key={friend.playerId} className={`arow friend-row ${friend.you ? "best" : ""}`}>
            <span className="friends-rank">{i + 1}</span>
            <span className="arow-text">
              <b>{friend.you ? `${playerName(friend)} (you)` : playerName(friend)}</b>
              <small className={friend.status}>
                {friend.you ? `Lv ${friend.level}` : `Lv ${friend.level} · ${whereText(friend, now)}`}
              </small>
            </span>
            <b className="friends-score">
              {board === "level" ? `Lv ${friend.level}` : boardScore(friend, board).toLocaleString("en-US")}
            </b>
          </div>
        ))}
      </div>
      {view.friends.length === 0 && <p className="hint">Add friends to rank yourself among them.</p>}
    </>
  );
}

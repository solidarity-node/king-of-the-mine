import { useEffect, useState } from "react";
import { emoteLabel, emotes, type MatchView, type SeatView } from "@kingofthemine/core";
import { playerName } from "../lib/names.ts";
import { play } from "../lib/sound.ts";
import { bubbleSeconds } from "./arenaMapping.ts";

/** When someone other than `seat` last said something in the match; 0 when nobody did lately. */
export function lastHeard(view: MatchView, seat: number): number {
  return (view.emotes ?? []).reduce((last, said) => (said.seat !== seat && said.at > last ? said.at : last), 0);
}

/**
 * The 💬 button by the thumb, at the bottom left of the arena (above the
 * dock's open sheet), and the phrases it opens: the free ones, then those
 * bought in the shop. When someone else talks, it wiggles and keeps a dot
 * until the player opens it.
 */
export function SayButton({
  view,
  me,
  to,
  serverTime,
  onSay,
}: {
  view: MatchView;
  me: SeatView;
  /** Who hears it: the opponent's name in a duel, "everyone" in 2v2. */
  to: string;
  serverTime: number;
  onSay: (emote: number) => void;
}) {
  const [open, setOpen] = useState(false);
  // What was said before the arena opened is not news.
  const [seenAt, setSeenAt] = useState(serverTime);
  const heard = lastHeard(view, me.seat);
  const unread = !open && heard > seenAt;

  const close = () => {
    setOpen(false);
    setSeenAt((seen) => Math.max(seen, heard));
  };
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <div className="say">
      {open && (
        <div className="say-fan" role="group" aria-label={`Say to ${to}`}>
          <b>Say to {to}</b>
          <div className="say-phrases">
            {[...emotes.map((_, index) => index), ...(me.emotesOwned ?? [])].map((emote) => (
              <button
                type="button"
                key={emote}
                className={emote >= emotes.length ? "bought" : ""}
                onClick={() => {
                  close();
                  onSay(emote);
                }}
              >
                {emoteLabel(emote)}
              </button>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        // A new key with each new phrase heard: the wiggle plays again.
        key={unread ? heard : "read"}
        className={`say-button ${open ? "open" : ""} ${unread ? "unread" : ""}`}
        aria-expanded={open}
        aria-label={open ? "Close the phrases" : unread ? "Say something (someone talked)" : "Say something"}
        onClick={() => {
          play(open ? "back" : "press");
          if (open) close();
          else {
            setOpen(true);
            setSeenAt((seen) => Math.max(seen, heard));
          }
        }}
      >
        {open ? "✕" : "💬"}
        {unread && <span className="say-dot" aria-hidden="true" />}
      </button>
    </div>
  );
}

/**
 * What the players said lately, as text under the scores: `mySeat` speaks
 * as "You" (null for a spectator). The seats in `onIslands` speak in
 * bubbles over their mascots in the 3D arena: their lines here are only
 * read out by screen readers, unless the arena is flat.
 */
export function EmoteBubbles({
  view,
  mySeat,
  onIslands,
  serverTime,
}: {
  view: MatchView;
  mySeat: number | null;
  onIslands: number[];
  serverTime: number;
}) {
  const players = view.players ?? [];
  const speaker = (seat: number) => {
    if (seat === mySeat) return "You";
    const player = players[seat];
    return player ? playerName(player) : "Player #";
  };
  return (
    <div className="emote-bubbles" aria-live="polite">
      {(view.emotes ?? [])
        .filter((said) => serverTime - said.at < bubbleSeconds)
        .map((said) => (
          <span
            key={`${said.at}-${said.seat}`}
            className={`emote-bubble ${said.seat === mySeat ? "mine" : ""} ${onIslands.includes(said.seat) ? "on-island" : ""}`}
          >
            <b>{speaker(said.seat)}</b> {emoteLabel(said.emote)}
          </span>
        ))}
    </div>
  );
}

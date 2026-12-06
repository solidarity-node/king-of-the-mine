import { emoteLabel, emotes, type MatchView, type SeatView } from "@kingofthemine/core";
import { playerName } from "../lib/names.ts";

/** The emotes the player can say: the free ones, then those bought in the shop. */
export function EmoteRow({ me, onSay }: { me: SeatView; onSay: (emote: number) => void }) {
  return (
    <div className="emote-row" role="group" aria-label="Say something">
      {[...emotes.map((_, index) => index), ...(me.emotesOwned ?? [])].map((emote) => (
        <button
          type="button"
          key={emote}
          className={emote >= emotes.length ? "bought" : ""}
          onClick={() => onSay(emote)}
        >
          {emoteLabel(emote)}
        </button>
      ))}
    </div>
  );
}

/** How long an emote stays over the arena, in seconds. */
const bubbleSeconds = 6;

/** What the players said lately, in bubbles over the arena; `mySeat` speaks as "You" (null for a spectator). */
export function EmoteBubbles({
  view,
  mySeat,
  serverTime,
}: {
  view: MatchView;
  mySeat: number | null;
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
          <span key={`${said.at}-${said.seat}`} className={`emote-bubble ${said.seat === mySeat ? "mine" : ""}`}>
            <b>{speaker(said.seat)}</b> {emoteLabel(said.emote)}
          </span>
        ))}
    </div>
  );
}

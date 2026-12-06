import { emoteLabel, emotes, type MatchView, type SeatView } from "@kingofthemine/core";
import { playerName } from "../lib/names.ts";

/** The emotes the player can say: the free ones, then those bought in the shop. */
export function EmoteRow({ me, onSay }: { me: SeatView; onSay: (emote: number) => void }) {
  return (
    <div className="emote-row" role="group" aria-label="Say something">
      {[...emotes.map((_, i) => i), ...(me.emotesOwned ?? [])].map((n) => (
        <button type="button" key={n} className={n >= emotes.length ? "bought" : ""} onClick={() => onSay(n)}>
          {emoteLabel(n)}
        </button>
      ))}
    </div>
  );
}

/** How long an emote stays over the arena, in seconds. */
const bubbleSeconds = 6;

/** What the players said lately, in bubbles over the arena. */
export function EmoteBubbles({ view, me, t }: { view: MatchView; me: SeatView; t: number }) {
  const players = view.players ?? [];
  const speaker = (seat: number) => {
    if (seat === me.seat) return "You";
    const player = players[seat];
    return player ? playerName(player) : "Player #";
  };
  return (
    <div className="emote-bubbles" aria-live="polite">
      {(view.emotes ?? [])
        .filter((e) => t - e.at < bubbleSeconds)
        .map((e) => (
          <span key={`${e.at}-${e.seat}`} className={`emote-bubble ${e.seat === me.seat ? "mine" : ""}`}>
            <b>{speaker(e.seat)}</b> {emoteLabel(e.emote)}
          </span>
        ))}
    </div>
  );
}

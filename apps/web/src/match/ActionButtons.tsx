import type { Act, ActionButton } from "./actions/rows.ts";

/** Plays the shake animation again on a button that cannot be used. */
function shake(el: HTMLElement) {
  el.classList.remove("shake");
  void el.offsetWidth;
  el.classList.add("shake");
}

/** The look of a button: greyed when it cannot be used, gold when it is the main one. */
function buttonTone(button: ActionButton): string {
  if (button.why) return "off";
  return button.primary ? "primary" : "";
}

/** The buttons of a row or an alert: each runs its move, or shakes and says why not. */
export function ActionButtons({ buttons, act }: { buttons: ActionButton[]; act: Act }) {
  return (
    <span className="arow-buttons">
      {buttons.map((b) => (
        <button
          type="button"
          key={b.label}
          className={`buy ${buttonTone(b)}`}
          aria-disabled={b.why !== null}
          title={b.why ? `${b.label}: ${b.why}` : undefined}
          onClick={(e) => {
            if (!b.run) return;
            if (b.why) return shake(e.currentTarget);
            act(b.run);
          }}
        >
          {b.label}
          {b.why && <small className="buy-why">({b.why})</small>}
        </button>
      ))}
    </span>
  );
}

/** The "?" next to an action: unfolds what it does. */
export function HelpButton({ name, open, onToggle }: { name: string; open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      className={`help-btn ${open ? "on" : ""}`}
      aria-expanded={open}
      aria-label={`What does ${name} do?`}
      onClick={onToggle}
    >
      ?
    </button>
  );
}

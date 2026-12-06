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
      {buttons.map((button) => (
        <button
          type="button"
          key={button.label}
          className={`buy ${buttonTone(button)}`}
          aria-disabled={button.why !== null}
          title={button.why ? `${button.label}: ${button.why}` : undefined}
          onClick={(event) => {
            if (!button.run) return;
            if (button.why) return shake(event.currentTarget);
            act(button.run);
          }}
        >
          {button.label}
          {button.why && <small className="buy-why">({button.why})</small>}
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

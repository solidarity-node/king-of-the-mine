import type { ChallengesView, Look } from "@kingofthemine/core";
import { Nugget } from "../ui/Rewards.tsx";
import { LookArt } from "./LookArt.tsx";
import { count } from "../lib/names.ts";

/** The button of a look: wear or take off, buy with nuggets, or how it is earned. */
function LookAction({
  look,
  view,
  worn,
  busy,
  onBuy,
  onWear,
}: {
  look: Look;
  view: ChallengesView;
  worn: boolean;
  busy: boolean;
  onBuy: (look: Look) => void;
  onWear: (look: Look, worn: boolean) => void;
}) {
  if (look.owned)
    return (
      <button
        type="button"
        className={`fit-price ${worn ? "wearing" : "wear"}`}
        disabled={busy}
        onClick={() => onWear(look, worn)}
      >
        {worn ? "Wearing · take off" : "Wear"}
      </button>
    );
  if (look.price > 0)
    return (
      <button
        type="button"
        className="fit-price nug"
        disabled={busy || view.nuggets < look.price}
        onClick={() => onBuy(look)}
      >
        <Nugget size={18} />
        {count(look.price)}
        {view.nuggets < look.price && <small>{count(look.price - view.nuggets)} more to go</small>}
      </button>
    );
  return <span className="fit-price ghost">🔒 Earn it: {look.from}</span>;
}

/** A frame or a title of the challenges, opened from the shop. */
export function LookSheet({
  look,
  view,
  avatar,
  busy,
  onClose,
  onBuy,
  onWear,
}: {
  look: Look;
  view: ChallengesView;
  avatar: number;
  busy: boolean;
  onClose: () => void;
  onBuy: (look: Look) => void;
  onWear: (look: Look, worn: boolean) => void;
}) {
  const worn = view.wearing[look.kind] === look.id;
  return (
    <div className="fit-veil" onClick={(event) => event.target === event.currentTarget && onClose()}>
      <div className="fit-sheet item-sheet" role="dialog" aria-label={look.name}>
        <div className="item-preview">
          <div className="fit-looks">
            {look.kind === "frame" ? (
              <LookArt look={look} avatar={avatar} size={96} />
            ) : (
              <span className="fit-title-art big">{look.name}</span>
            )}
            <b>{look.kind === "frame" ? "Around your avatar" : "Under your name"}</b>
          </div>
        </div>
        <div className="fit-actions">
          <LookAction look={look} view={view} worn={worn} busy={busy} onBuy={onBuy} onWear={onWear} />
          <button type="button" className="fit-price ghost" onClick={onClose}>
            Back to the stall
          </button>
        </div>
      </div>
    </div>
  );
}

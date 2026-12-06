import type { ArtName } from "@kingofthemine/core";
import { Art } from "./Art.tsx";

// The small pieces of the challenges, shared by the
// notice board, the shop, the miner's card and the end of a match: the
// nugget, the chest, a medal, and the class of a frame.

/** A gold nugget, the currency earned by playing. Decorative. */
export function Nugget({ size = 20 }: { size?: number }) {
  return (
    <svg className="nugget" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path
        d="M3.5 15c-1-4 2-8.2 6.2-9.2 3-.8 6 .1 8 2 3 2.4 3.2 6.2 1 8.8-2 2.2-6 3.2-9 3-3-.2-5.4-1.8-6.2-4.6z"
        fill="#f2c14e"
        stroke="#160f24"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path d="M8.6 9.4c1.2-1 2.8-1.6 4.4-1.6" stroke="#fff3c4" strokeWidth="2" strokeLinecap="round" fill="none" />
      <circle cx="15.5" cy="13.5" r="1.3" fill="#c9952a" />
    </svg>
  );
}

/** The player's nuggets; a tap opens the shop. */
export function NuggetChip({ nuggets, onClick }: { nuggets: number; onClick?: () => void }) {
  const text = nuggets.toLocaleString("en-US");
  if (!onClick)
    return (
      <span className="nugget-chip" role="img" aria-label={`${text} nuggets`}>
        <Nugget size={22} />
        {text}
      </span>
    );
  return (
    <button type="button" className="nugget-chip" onClick={onClick} aria-label={`${text} nuggets: open the shop`}>
      <Nugget size={22} />
      {text}
    </button>
  );
}

/** A diamond, the premium currency: icy white and blue, where the gems of a match are purple. Decorative. */
export function Diamond({ size = 20 }: { size?: number }) {
  return (
    <svg className="diamond" viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d="M2 9.5 L12 21 L22 9.5Z" fill="#8fdcff" stroke="#160f24" strokeWidth="2" strokeLinejoin="round" />
      <path d="M6 4.5 H18 L22 9.5 H2Z" fill="#f2fcff" stroke="#160f24" strokeWidth="2" strokeLinejoin="round" />
      <path
        d="M9 9.5 L12 21 L15 9.5 M6 4.5 L9 9.5 M18 4.5 L15 9.5"
        fill="none"
        stroke="#160f24"
        strokeWidth="1.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** The player's diamonds; a tap shows the Jeweler's counter. */
export function DiamondChip({ diamonds, onClick }: { diamonds: number; onClick: () => void }) {
  const text = diamonds.toLocaleString("en-US");
  return (
    <button
      type="button"
      className="nugget-chip diamond-chip"
      onClick={onClick}
      aria-label={`${text} diamonds: get more`}
    >
      <Diamond size={22} />
      {text}
      <span className="diamond-plus" aria-hidden="true">
        +
      </span>
    </button>
  );
}

/** The chest of the day, shut or open. Decorative. */
export function Chest({ open, size = 64 }: { open: boolean; size?: number }) {
  return (
    <svg
      className={`chest ${open ? "opened" : ""}`}
      viewBox="0 0 64 56"
      width={size}
      height={(size * 56) / 64}
      aria-hidden="true"
    >
      <g className="chest-glow">
        <path d="M32 22 L18 -2 M32 22 L32 -6 M32 22 L46 -2" stroke="#ffd86b" strokeWidth="4" strokeLinecap="round" />
      </g>
      <path
        d="M6 26h52v22a5 5 0 0 1-5 5H11a5 5 0 0 1-5-5z"
        fill="#8a5a35"
        stroke="#160f24"
        strokeWidth="4"
        strokeLinejoin="round"
      />
      <path d="M6 36h52" stroke="#160f24" strokeWidth="3" />
      <g className="chest-lid">
        <path
          d="M6 26c0-11 8-17 26-17s26 6 26 17z"
          fill="#a8703f"
          stroke="#160f24"
          strokeWidth="4"
          strokeLinejoin="round"
        />
        <path d="M20 12v14M44 12v14" stroke="#5c4129" strokeWidth="3" />
      </g>
      <rect x="26" y="22" width="12" height="14" rx="3" fill="#f2c14e" stroke="#160f24" strokeWidth="3" />
    </svg>
  );
}

const tierNames = ["none", "bronze", "silver", "gold"];

/** The name of a medal's colour: 1 bronze, 2 silver, 3 gold. */
export const tierName = (tier: number) => tierNames[tier] ?? "none";

/** A medal: an achievement's drawing in a rim of its colour; grey before it is earned. Decorative. */
export function Medal({
  art,
  tier,
  size = 64,
  stars = 0,
}: {
  art: string;
  tier: number;
  size?: number;
  stars?: number;
}) {
  return (
    <span className={`medal ${tierName(tier)}`} style={{ width: size, height: size }}>
      <Art name={art as ArtName} size={Math.round(size * 0.74)} />
      {stars > 0 && <span className="medal-stars">{"★".repeat(stars)}</span>}
    </span>
  );
}

/** The class of a frame worn around an avatar; "" for none. */
export const frameClass = (frame: string) => (frame ? `look-${frame}` : "");

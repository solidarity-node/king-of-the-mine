import { artDataUrl, type ArtName } from "@kingofthemine/core";

/** A piece of the game's art. Decorative unless given a label. */
export function Art({ name, size = 32, label }: { name: ArtName; size?: number; label?: string }) {
  return (
    <img
      className="art"
      src={artDataUrl(name)}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      draggable={false}
    />
  );
}

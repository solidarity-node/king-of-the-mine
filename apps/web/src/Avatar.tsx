import { artDataUrl, avatarArt } from "@clickerwars/core";

/** The avatar a player shows: the one they chose, or else the mascot of the race of their last match. */
export function avatarIndex(p: { avatar: number; race?: number }): number {
  if (p.avatar >= 0 && p.avatar < avatarArt.length) return p.avatar;
  return p.race !== undefined && p.race >= 0 ? p.race : 0; // the first avatars are the race mascots, in race order
}

/** An avatar, tinted when it is a level avatar. Decorative. */
export function Avatar({ index, size }: { index: number; size: number }) {
  const a = avatarArt[index] ?? avatarArt[0]!;
  return <img className={`art avatar ${a.tint ? `tint-${a.tint}` : ""}`} src={artDataUrl(a.art)} width={size} height={size} alt="" aria-hidden="true" draggable={false} />;
}

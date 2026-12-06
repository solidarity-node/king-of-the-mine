import type { Twist } from "./goals.ts";

const twistIcon: Record<Twist["kind"], string> = { bonus: "▲", malus: "▼", ban: "⊘", must: "!" };

/** A level's rules as coloured chips; `mini` for the strip under the goal during the level. */
export function TwistChips({ twists, mini = false }: { twists: Twist[]; mini?: boolean }) {
  if (twists.length === 0) return null;
  return (
    <div className={mini ? "story-twists-mini" : "story-twists"}>
      {twists.map((x) => (
        <span key={x.text} className={`story-twist ${x.kind}`}>
          <i aria-hidden="true">{twistIcon[x.kind]}</i>
          {x.text}
        </span>
      ))}
    </div>
  );
}

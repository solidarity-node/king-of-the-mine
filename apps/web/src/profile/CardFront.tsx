import type { PlayerCard, PlayerLook } from "@kingofthemine/core";
import { Avatar } from "../ui/Avatar.tsx";
import { Medal, frameClass } from "../ui/Rewards.tsx";
import { playerPage } from "../lib/chainLinks.ts";
import { allTimeText, rankText, ratingText } from "./cardText.ts";
import { count } from "../lib/names.ts";

/** The front of the card: the avatar in its frame, the name, the title, the medals, the experience, the ratings and wins. */
export function CardFront({
  card,
  look,
  name,
  level,
  avatar,
  hidden,
  startingRating,
}: {
  card: PlayerCard | null;
  look: PlayerLook | null;
  name: string;
  level: number;
  /** The avatar shown. */
  avatar: number;
  /** Whether the card is turned over. */
  hidden: boolean;
  /** The rating before a first ranked match, from the server; null until read. */
  startingRating: number | null;
}) {
  // The experience to the next level; 50 before the chain knows the player.
  const levelXp = card?.levelXp ?? 0;
  const nextLevelXp = card?.nextLevelXp ?? 50;
  return (
    <section
      className={`mcard-face mcard-front ${look?.background ? `bg-${look.background}` : ""}`}
      aria-hidden={hidden}
    >
      <span className={`mcard-ring ${look?.frame ? frameClass(look.frame) : (card?.frame ?? "")}`}>
        <Avatar index={avatar} size={112} />
      </span>
      <p className="mcard-name">{name}</p>
      <span className="mcard-title">
        <span className={`ranking-level ${card?.frame ?? ""}`}>Lv {level}</span> {card?.title}
        {look?.title ? (
          <>
            {card?.title ? " · " : " "}
            <em>{look.title}</em>
          </>
        ) : null}
      </span>
      {look && look.badges.length > 0 && (
        <div
          className="mcard-badges"
          role="group"
          aria-label={`Best medals: ${look.badges.map((badge) => badge.name).join(", ")}`}
        >
          {look.badges.map((badge) => (
            <Medal key={badge.name} art={badge.art} tier={badge.tier} size={46} />
          ))}
          <small>
            {look.medals} of {look.allMedals} medals
          </small>
        </div>
      )}
      <span className="mcard-xp" aria-hidden="true">
        <span style={{ width: `${Math.min(100, (levelXp / Math.max(1, nextLevelXp)) * 100)}%` }} />
      </span>
      <span className="mcard-xptext">
        {count(levelXp)} / {count(nextLevelXp)} XP to level {level + 1}
      </span>
      <div className="mcard-stats">
        <div>
          <b>{ratingText(card, 0, startingRating)}</b>
          <small>1v1 · {rankText(card, 0)}</small>
        </div>
        <div>
          <b>{ratingText(card, 1, startingRating)}</b>
          <small>2v2 · {rankText(card, 1)}</small>
        </div>
        <div>
          <b>{card?.wins ?? 0}</b>
          <small>wins of {card?.matches ?? 0}</small>
        </div>
      </div>
      {card && <p className="mcard-chain">{allTimeText(card)}</p>}
      {card && card.since > 0 && (
        <p className="mcard-chain">
          Player #{card.playerId} on Gno.land since{" "}
          {new Date(card.since * 1000).toLocaleDateString("en-US", { month: "short", day: "numeric" })} ·{" "}
          <a href={playerPage(card.playerId)} target="_blank" rel="noreferrer">
            see it ↗
          </a>
        </p>
      )}
    </section>
  );
}

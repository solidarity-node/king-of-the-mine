import type { ArtName, OpenMatch, PlayerMatch } from "@kingofthemine/core";
import { Art } from "../ui/Art.tsx";
import { statusText } from "./homeText.ts";

/** The sheets the home page opens. */
export type HomeSheet = "friends" | "create" | "join" | "myMatches" | "ranking";

export const sheetTitles: Record<HomeSheet, string> = {
  friends: "Friends",
  create: "A match anyone can join",
  join: "Open matches",
  myMatches: "Your matches",
  ranking: "Ranking",
};

/** A row of the list at the bottom of the home page: a sheet, or How to play. */
export interface MoreItem {
  key: HomeSheet | "help";
  label: string;
  art: ArtName;
  note: string;
}

/** The rows of the list at the bottom of the home page, with what each says now. */
export function moreItems(
  current: PlayerMatch | null,
  myMatches: PlayerMatch[] | null,
  openMatches: OpenMatch[] | null,
): MoreItem[] {
  return [
    { key: "ranking", label: "Ranking", art: "crystal-forge", note: "The three boards" },
    {
      key: "myMatches",
      label: "My matches",
      art: "strongbox",
      note: current ? `#${current.id} is ${statusText[current.status]}` : `${myMatches?.length ?? 0} played`,
    },
    { key: "create", label: "Create a match", art: "prospector", note: "Anyone can join" },
    {
      key: "join",
      label: "Join a match",
      art: "raid",
      note: openMatches?.length ? `${openMatches.length} open now` : "None open now",
    },
    { key: "help", label: "How to play", art: "gem", note: "In one minute" },
  ];
}

/** The short list at the bottom of the home page: each row opens its sheet, or How to play. */
export function HomeMore({
  items,
  sheet,
  helpOpen,
  onSheet,
  onHelp,
}: {
  items: MoreItem[];
  sheet: HomeSheet | null;
  helpOpen: boolean;
  onSheet: (sheet: HomeSheet) => void;
  onHelp: () => void;
}) {
  return (
    <nav className="home-more" aria-label="More">
      {items.map((item) => (
        <button
          type="button"
          key={item.key}
          aria-expanded={item.key === "help" ? helpOpen : sheet === item.key}
          onClick={() => (item.key === "help" ? onHelp() : onSheet(item.key))}
        >
          <Art name={item.art} size={28} />
          <span>{item.label}</span>
          <small>{item.note}</small>
        </button>
      ))}
    </nav>
  );
}

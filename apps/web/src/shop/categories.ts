// The shop's two parts and their categories, each a tab over the grid.
import { skinCategories, type Look, type ShopItem, type SkinCategory } from "@kingofthemine/core";

/** What a part of the shop is paid with. */
export type Part = "nuggets" | "premium";

export interface Category {
  id: string;
  name: string;
  /** The shop's items of the category; frames and titles come from the challenges' looks instead. */
  test?: (item: ShopItem) => boolean;
  looks?: Look["kind"];
}

const skinNames: Record<SkinCategory, string> = {
  crystal: "Crystal",
  burst: "Tap burst",
  island: "Island",
  mascot: "Mascot",
  pickaxe: "Pickaxe",
  attacks: "Raiders",
  buildings: "Buildings",
  heroes: "Heroes",
};

export const categories: Record<Part, Category[]> = {
  nuggets: [
    { id: "hats", name: "Hats", test: (item) => item.slot === "hat" },
    { id: "props", name: "Island props", test: (item) => item.slot === "front" || item.slot === "back" },
    { id: "taps", name: "Taps", test: (item) => item.slot === "tap" || item.slot === "numbers" },
    {
      id: "say",
      name: "Phrases & moves",
      test: (item) => (item.kind === "emote" && item.nuggets !== undefined) || item.slot === "victory",
    },
    { id: "cards", name: "Card backgrounds", test: (item) => item.slot === "card" },
    { id: "frames", name: "Frames", looks: "frame" },
    { id: "titles", name: "Titles", looks: "title" },
    { id: "moss", name: "Moss", test: (item) => item.kind === "skin" && item.nuggets !== undefined },
  ],
  premium: [
    { id: "packs", name: "Packs", test: (item) => item.kind === "pack" || item.kind === "perk" },
    { id: "sets", name: "Collections", test: (item) => item.kind === "set" },
    ...skinCategories.map(
      (category): Category => ({
        id: category,
        name: skinNames[category],
        test: (item) => item.kind === "skin" && item.category === category && item.diamonds !== undefined,
      }),
    ),
    { id: "emotes", name: "Emotes", test: (item) => item.kind === "emote" && item.diamonds !== undefined },
  ],
};

/** The items a category shows: those for sale, owned, or premium, cheapest first. */
export function itemsOf(category: Category, items: ShopItem[]): ShopItem[] {
  const { test } = category;
  if (!test) return [];
  return items
    .filter((item) => test(item) && (item.forSale || item.owned || item.diamonds !== undefined))
    .sort((a, b) => (a.nuggets ?? a.diamonds ?? 0) - (b.nuggets ?? b.diamonds ?? 0));
}

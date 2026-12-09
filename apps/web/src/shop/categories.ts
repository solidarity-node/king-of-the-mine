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

/** A decoration slot, as its own category. */
const inSlots =
  (...slots: string[]) =>
  (item: ShopItem) =>
    slots.includes(item.slot ?? "");

/**
 * Each part shows what it pays for: what nuggets buy, and everything
 * diamonds buy. An item with both prices shows in both.
 */
export const categories: Record<Part, Category[]> = {
  nuggets: [
    { id: "taps", name: "Taps", test: (item) => inSlots("tap", "numbers")(item) && item.nuggets !== undefined },
    { id: "say", name: "Phrases", test: (item) => item.kind === "emote" && item.nuggets !== undefined },
    { id: "moss", name: "Moss", test: (item) => item.kind === "skin" && item.nuggets !== undefined },
    { id: "frames", name: "Frames", looks: "frame" },
    { id: "titles", name: "Titles", looks: "title" },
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
    { id: "hats", name: "Hats", test: inSlots("hat") },
    { id: "props", name: "Island props", test: inSlots("front", "back") },
    {
      id: "emotes",
      name: "Emotes & moves",
      test: (item) => (item.kind === "emote" && item.diamonds !== undefined) || item.slot === "victory",
    },
    { id: "taps", name: "Taps", test: (item) => inSlots("tap", "numbers")(item) && item.diamonds !== undefined },
    { id: "cards", name: "Card backgrounds", test: inSlots("card") },
  ],
};

/** The items a category shows: those for sale, owned, or premium, cheapest first. */
export function itemsOf(category: Category, items: ShopItem[]): ShopItem[] {
  const { test } = category;
  if (!test) return [];
  return items
    .filter((item) => test(item) && (item.forSale || item.owned || item.diamonds !== undefined))
    .sort((x, y) => (x.nuggets ?? x.diamonds ?? 0) - (y.nuggets ?? y.diamonds ?? 0));
}

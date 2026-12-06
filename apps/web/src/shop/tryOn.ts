// What the fitting room shows: what the player wears, with the item opened tried on.
import {
  decorSlots,
  skinCategories,
  type Decorations,
  type ShopItem,
  type ShopView,
  type Skins,
} from "@kingofthemine/core";

/** Whether the fitting room shows an item on the island in 3D, rather than as a sample or a drawing. */
export function showsIn3D(item: ShopItem): boolean {
  return (
    item.kind === "skin" ||
    item.kind === "set" ||
    item.kind === "pack" ||
    item.kind === "emote" ||
    item.slot === "hat" ||
    item.slot === "front" ||
    item.slot === "back"
  );
}

/** The skins and decorations of the island, as worn now, with the item tried on. */
export function triedOn(shop: ShopView, item: ShopItem): { skins: Skins; decorations: Decorations } {
  const byId = (id: string) => shop.items.find((candidate) => candidate.id === id);
  let skins = Object.fromEntries(
    skinCategories.map((category) => [category, byId(shop.wearing[category])?.theme ?? "base"]),
  ) as Skins;
  if (item.kind === "skin" && item.category) skins = { ...skins, [item.category]: item.theme ?? "base" };
  const setTheme = item.kind === "set" ? item.theme : undefined;
  if (setTheme) skins = Object.fromEntries(skinCategories.map((category) => [category, setTheme])) as Skins;
  if (item.kind === "pack") skins = { ...skins, crystal: "founder" };
  const decorations: Decorations = Object.fromEntries(
    decorSlots.flatMap((slot) => {
      const variant = byId(shop.decorations[slot])?.variant;
      return variant ? [[slot, variant]] : [];
    }),
  );
  if (item.slot && item.variant) decorations[item.slot] = item.variant;
  return { skins, decorations };
}

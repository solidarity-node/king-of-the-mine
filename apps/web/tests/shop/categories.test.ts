import { skinCategories, type ShopItem } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { categories, itemsOf } from "../../src/shop/categories.ts";

const item = (fields: Partial<ShopItem>): ShopItem => ({
  id: "x",
  name: "x",
  kind: "decor",
  what: "",
  owned: false,
  forSale: true,
  ...fields,
});
const category = (part: "nuggets" | "premium", id: string) => {
  const found = categories[part].find((entry) => entry.id === id);
  if (!found) throw new Error(`no category ${id}`);
  return found;
};

describe("the shop's categories", () => {
  it("has a premium tab for each skin category", () => {
    const ids = categories.premium.map((entry) => entry.id);
    for (const skin of skinCategories) expect(ids).toContain(skin);
  });

  it("shows what is for sale, owned or premium, cheapest first", () => {
    const hats = [
      item({ id: "big", slot: "hat", nuggets: 300 }),
      item({ id: "old", slot: "hat", nuggets: 10, forSale: false }),
      item({ id: "kept", slot: "hat", nuggets: 20, forSale: false, owned: true }),
      item({ id: "small", slot: "hat", nuggets: 100 }),
      item({ id: "prop", slot: "front", nuggets: 50 }),
    ];
    expect(itemsOf(category("nuggets", "hats"), hats).map((entry) => entry.id)).toEqual(["kept", "small", "big"]);
  });

  it("leaves the frames and titles to the challenges' looks", () => {
    expect(itemsOf(category("nuggets", "frames"), [item({ slot: "card" })])).toEqual([]);
  });
});

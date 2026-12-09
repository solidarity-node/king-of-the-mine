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
    const taps = [
      item({ id: "big", slot: "tap", nuggets: 300 }),
      item({ id: "old", slot: "tap", nuggets: 10, forSale: false }),
      item({ id: "kept", slot: "numbers", nuggets: 20, forSale: false, owned: true }),
      item({ id: "small", slot: "tap", nuggets: 100 }),
      item({ id: "hat", slot: "hat", nuggets: 50 }),
    ];
    expect(itemsOf(category("nuggets", "taps"), taps).map((entry) => entry.id)).toEqual(["kept", "small", "big"]);
  });

  it("shows an item with both prices in both parts, and what only diamonds buy in the premium part", () => {
    const both = item({ id: "pop", slot: "tap", nuggets: 300, diamonds: 100 });
    const hat = item({ id: "party", slot: "hat", diamonds: 100 });
    const moss = item({ id: "moss-pickaxe", kind: "skin", category: "pickaxe", nuggets: 400, diamonds: 100 });
    expect(itemsOf(category("nuggets", "taps"), [both, hat])).toEqual([both]);
    expect(itemsOf(category("premium", "taps"), [both, hat])).toEqual([both]);
    expect(itemsOf(category("premium", "hats"), [both, hat])).toEqual([hat]);
    expect(categories.nuggets.some((entry) => entry.test?.(hat))).toBe(false);
    expect(itemsOf(category("nuggets", "moss"), [moss])).toEqual([moss]);
    expect(itemsOf(category("premium", "pickaxe"), [moss])).toEqual([moss]);
  });

  it("leaves the frames and titles to the challenges' looks", () => {
    expect(itemsOf(category("nuggets", "frames"), [item({ slot: "card" })])).toEqual([]);
  });
});

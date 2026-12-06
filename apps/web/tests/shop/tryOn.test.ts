import type { ShopItem, ShopView } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import { showsIn3D, triedOn } from "../../src/shop/tryOn.ts";

const item = (fields: Partial<ShopItem>): ShopItem => ({
  id: "x",
  name: "x",
  kind: "decor",
  what: "",
  owned: true,
  forSale: true,
  ...fields,
});

const shop = {
  items: [
    item({ id: "lava-crystal", kind: "skin", category: "crystal", theme: "lava" }),
    item({ id: "crown", slot: "hat", variant: "crown" }),
  ],
  wearing: {
    crystal: "lava-crystal",
    burst: "",
    island: "",
    mascot: "",
    pickaxe: "",
    attacks: "",
    buildings: "",
    heroes: "",
  },
  decorations: { hat: "crown" },
} as unknown as ShopView;

describe("the fitting room", () => {
  it("shows skins, collections, packs, emotes and island decorations in 3D", () => {
    expect(showsIn3D(item({ kind: "skin" }))).toBe(true);
    expect(showsIn3D(item({ slot: "back" }))).toBe(true);
    expect(showsIn3D(item({ slot: "tap" }))).toBe(false);
  });

  it("dresses the island as worn now", () => {
    const { skins, decorations } = triedOn(shop, item({ slot: "tap" }));
    expect(skins.crystal).toBe("lava");
    expect(skins.island).toBe("base");
    expect(decorations).toEqual({ hat: "crown" });
  });

  it("tries the opened item on", () => {
    expect(triedOn(shop, item({ kind: "skin", category: "island", theme: "frost" })).skins.island).toBe("frost");
    expect(Object.values(triedOn(shop, item({ kind: "set", theme: "moss" })).skins)).toEqual(Array(8).fill("moss"));
    expect(triedOn(shop, item({ kind: "pack" })).skins.crystal).toBe("founder");
    expect(triedOn(shop, item({ slot: "hat", variant: "beret" })).decorations.hat).toBe("beret");
  });
});

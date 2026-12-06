import { describe, expect, it } from "vitest";
import { showsIn3D, triedOn } from "../../src/shop/tryOn.ts";
import { shopItem, shopView } from "../fixtures.ts";

const shop = shopView({
  items: [
    shopItem({ id: "lava-crystal", kind: "skin", category: "crystal", theme: "lava" }),
    shopItem({ id: "crown", slot: "hat", variant: "crown" }),
  ],
  wearing: { ...shopView().wearing, crystal: "lava-crystal" },
  decorations: { ...shopView().decorations, hat: "crown" },
});

describe("the fitting room", () => {
  it("shows skins, collections, packs, emotes and island decorations in 3D", () => {
    expect(showsIn3D(shopItem({ kind: "skin" }))).toBe(true);
    expect(showsIn3D(shopItem({ slot: "back" }))).toBe(true);
    expect(showsIn3D(shopItem({ slot: "tap" }))).toBe(false);
  });

  it("dresses the island as worn now", () => {
    const { skins, decorations } = triedOn(shop, shopItem({ slot: "tap" }));
    expect(skins.crystal).toBe("lava");
    expect(skins.island).toBe("base");
    expect(decorations).toEqual({ hat: "crown" });
  });

  it("tries the opened item on", () => {
    expect(triedOn(shop, shopItem({ kind: "skin", category: "island", theme: "frost" })).skins.island).toBe("frost");
    expect(Object.values(triedOn(shop, shopItem({ kind: "set", theme: "moss" })).skins)).toEqual(Array(8).fill("moss"));
    expect(triedOn(shop, shopItem({ kind: "pack" })).skins.crystal).toBe("founder");
    expect(triedOn(shop, shopItem({ slot: "hat", variant: "beret" })).decorations.hat).toBe("beret");
  });
});

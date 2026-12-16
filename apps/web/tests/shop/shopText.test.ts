import type { ShopItem } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  countdown,
  diamondsBought,
  dollars,
  gnot,
  isWorn,
  lookPriceTone,
  nuggetsBought,
  ownedNote,
  tapSampleHint,
} from "../../src/shop/shopText.ts";
import { look, shopItem, shopView } from "../fixtures.ts";

/** The moss hat, not owned yet. */
const item = (fields: Partial<ShopItem>) => shopItem({ id: "moss-hat", name: "Moss hat", owned: false, ...fields });

describe("the shop's words", () => {
  it("writes prices and the stall's countdown", () => {
    expect(dollars(499)).toBe("$4.99");
    expect(gnot(1_500_000, false)).toBe("1.5 test GNOT");
    expect(gnot(1_500_000, true)).toBe("1.5 GNOT");
    expect(countdown(7 * 3600 + 5 * 60 + 9)).toBe("07:05:09");
  });

  it("says what a purchase did", () => {
    expect(nuggetsBought(item({ slot: "hat", nuggets: 120 }))).toBe("Moss hat is yours, for 120 nuggets. Wearing it.");
    expect(nuggetsBought(item({ kind: "emote", nuggets: 40 }))).toBe(
      "Moss hat is yours, for 40 nuggets. Say it in your next match.",
    );
    expect(diamondsBought(item({ kind: "skin", diamonds: 300 }))).toBe(
      "Moss hat is yours, for 300 diamonds. Wearing it. Saved on chain ✓",
    );
    expect(diamondsBought(item({ slot: "hat", diamonds: 300 }))).toBe(
      "Moss hat is yours, for 300 diamonds. Saved on chain ✓",
    );
  });

  it("knows what is worn", () => {
    const empty = shopView();
    const shop = shopView({
      decorations: { ...empty.decorations, hat: "moss-hat" },
      wearing: { ...empty.wearing, crystal: "lava-crystal" },
    });
    expect(isWorn(shop, item({ slot: "hat" }))).toBe(true);
    expect(isWorn(shop, item({ id: "lava-crystal", kind: "skin", category: "crystal" }))).toBe(true);
    expect(isWorn(shop, item({ kind: "emote" }))).toBe(false);
    expect(isWorn(null, item({ slot: "hat" }))).toBe(false);
  });

  it("colours a look's price", () => {
    expect(lookPriceTone(look({ owned: true }), 0)).toBe("yours");
    expect(lookPriceTone(look({ price: 50 }), 80)).toBe("nug");
    expect(lookPriceTone(look({ price: 50 }), 20)).toBe("need");
    expect(lookPriceTone(look({}), 20)).toBe("lock");
  });

  it("words an owned item and the tap sample", () => {
    expect(ownedNote(item({ kind: "emote" }))).toBe("Yours: say it in a match");
    expect(ownedNote(item({ slot: "victory" }))).toBe("Yours: win to see it");
    expect(ownedNote(item({}))).toBe("Yours");
    expect(tapSampleHint(false, true)).toBe("Only you see your numbers fly");
    expect(tapSampleHint(true, false)).toBe("The sound is off: turn it on in the menu to hear it");
  });
});

import type { PlayerCard } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  allTimeText,
  cardName,
  friendLink,
  nameCheckText,
  nameCheckTone,
  nameWaitsFor,
  plainRefusal,
  rankText,
  ratingText,
  saveCostText,
} from "../../src/profile/cardText.ts";
import { friendsView, friendView, playerCard } from "../fixtures.ts";

const card = (fields: Partial<PlayerCard>) => playerCard({ ratings: [1250], ranks: [3, 0], ...fields });

describe("the card's words", () => {
  it("drops the realm from a refusal", () => {
    expect(plainRefusal("players: this name is taken")).toBe("This name is taken");
    expect(plainRefusal("shop: a new name costs 400 diamonds; you have 0")).toBe(
      "A new name costs 400 diamonds; you have 0",
    );
    expect(plainRefusal("too short")).toBe("Too short");
  });

  it("names the card", () => {
    expect(cardName(card({ name: "ann" }), false)).toBe("ann");
    expect(cardName(card({ ranked: false }), true)).toBe("Guest");
    expect(cardName(card({}), false)).toBe("Player #7");
    expect(cardName(card({ playerId: 0 }), false)).toBe("Player");
    expect(cardName(undefined, false)).toBe("…");
  });

  it("writes ratings and ranks", () => {
    expect(ratingText(card({}), 0, 1_000)).toBe("1,250");
    expect(ratingText(card({ ratings: [1250] }), 1, 1_000)).toBe("1,000");
    expect(ratingText(null, 0, 1_200)).toBe("1,200");
    expect(ratingText(null, 0, null)).toBe("—");
    expect(rankText(card({}), 0)).toBe("#3");
    expect(rankText(card({}), 1)).toBe("unranked");
  });

  it("says whose season the ratings are, and the all-time ones", () => {
    expect(allTimeText(card({ season: 1, allTimeRatings: [1016, 1000] }))).toBe(
      "Season 1 ratings · all-time 1,016 in 1v1, 1,000 in 2v2",
    );
    expect(allTimeText(card({}))).toBe("Preseason ratings · all-time 1,000 in 1v1, 1,000 in 2v2");
    expect(allTimeText(null)).toBeNull();
  });

  it("says what the name check found", () => {
    expect(nameCheckText(false, "ann", null)).toBe("Your name now · a new one costs diamonds");
    expect(nameCheckText(false, "", null)).toBe("No name yet");
    expect(nameCheckText(false, "", null, 5)).toBe("Reach level 5 to choose your name");
    expect(nameCheckText(true, "bob", null)).toBe("Checking…");
    expect(nameCheckText(true, "bob", { ok: true, reason: "", cost: 0 })).toBe("✓ Available");
    expect(nameCheckText(true, "bob", { ok: true, reason: "", cost: 400 })).toBe("✓ Available · 400 diamonds");
    expect(nameCheckText(true, "bob", { ok: false, reason: "Taken", cost: 0 })).toBe("Taken");
    expect(nameCheckTone(true, { ok: true, reason: "", cost: 0 })).toBe("good");
    expect(nameCheckTone(false, { ok: true, reason: "", cost: 0 })).toBe("");
    expect(nameCheckTone(true, { ok: false, reason: "Taken", cost: 0 })).toBe("bad");
    expect(nameCheckTone(true, null)).toBe("");
  });

  it("waits for the name level before a first name, never for a new one", () => {
    const rule = { min: 3, max: 16, allowed: "abc", level: 5 };
    expect(nameWaitsFor(false, 4, rule)).toBe(5);
    expect(nameWaitsFor(false, 5, rule)).toBeNull();
    expect(nameWaitsFor(true, 1, rule)).toBeNull();
    expect(nameWaitsFor(false, 1, null)).toBeNull();
  });

  it("says who pays the save, and what a new name costs", () => {
    expect(saveCostText(false, null)).toBe("One transaction on Gno.land; the game pays its fee.");
    expect(saveCostText(true, { ok: true, reason: "", cost: 400 })).toBe(
      "One transaction on Gno.land; the game pays its fee. Your new name costs 400 diamonds.",
    );
    expect(saveCostText(true, { ok: false, reason: "Poor", cost: 400 })).toBe(
      "One transaction on Gno.land; the game pays its fee.",
    );
  });
});

describe("friendLink", () => {
  const view = friendsView;
  const seven = [friendView({ playerId: 7 })];

  it("finds where the reader stands with the player", () => {
    expect(friendLink(view({ friends: seven }), card({}))).toBe("friend");
    expect(friendLink(view({ sent: seven }), card({}))).toBe("sent");
    expect(friendLink(view({ received: seven }), card({}))).toBe("received");
    expect(friendLink(view({}), card({}))).toBe("none");
  });

  it("knows nothing before the friends are read, or for a guest", () => {
    expect(friendLink(null, card({}))).toBeNull();
    expect(friendLink(view({ need: "signin" }), card({}))).toBeNull();
  });
});

import type { FriendsView, PlayerCard } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  cardName,
  friendLink,
  nameCheckText,
  nameCheckTone,
  plainRefusal,
  rankText,
  ratingText,
} from "../../src/profile/cardText.ts";

const card = (fields: Partial<PlayerCard>) =>
  ({ playerId: 7, name: "", ranked: true, ratings: [1250], ranks: [3, 0], ...fields }) as PlayerCard;

describe("the card's words", () => {
  it("drops the realm from a refusal", () => {
    expect(plainRefusal("players: this name is taken")).toBe("This name is taken");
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
    expect(ratingText(card({}), 0)).toBe("1,250");
    expect(ratingText(card({}), 1)).toBe("1,000");
    expect(ratingText(null, 0)).toBe("1,000");
    expect(rankText(card({}), 0)).toBe("#3");
    expect(rankText(card({}), 1)).toBe("unranked");
  });

  it("says what the name check found", () => {
    expect(nameCheckText(false, "ann", null)).toBe("Your name now");
    expect(nameCheckText(false, "", null)).toBe("No name yet");
    expect(nameCheckText(true, "bob", null)).toBe("Checking…");
    expect(nameCheckText(true, "bob", { ok: true, reason: "" })).toBe("✓ Available");
    expect(nameCheckText(true, "bob", { ok: false, reason: "Taken" })).toBe("Taken");
    expect(nameCheckTone(true, { ok: true, reason: "" })).toBe("good");
    expect(nameCheckTone(false, { ok: true, reason: "" })).toBe("");
    expect(nameCheckTone(true, { ok: false, reason: "Taken" })).toBe("bad");
    expect(nameCheckTone(true, null)).toBe("");
  });
});

describe("friendLink", () => {
  const view = (fields: Partial<FriendsView>) =>
    ({ friends: [], sent: [], received: [], ...fields }) as unknown as FriendsView;
  const seven = [{ playerId: 7 }] as FriendsView["friends"];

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

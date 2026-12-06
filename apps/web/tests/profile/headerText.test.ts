import type { ChallengesView, PlayerCard, PlayerProfile } from "@kingofthemine/core";
import { describe, expect, it } from "vitest";
import {
  accountLabel,
  challengesDone,
  levelShare,
  myName,
  shopLabel,
  signInText,
} from "../../src/profile/headerText.ts";

const email = { kind: "email" as const, label: "ann@example.com" };
const wallet = { kind: "wallet" as const, label: "g1abcdefghijklmnopqrstuvwxyz" };

describe("the header's words", () => {
  it("names the player", () => {
    expect(myName(email, { name: "ann", playerId: 3 } as PlayerCard)).toBe("ann");
    expect(myName(null, null)).toBe("Guest");
    expect(myName(email, { name: "", playerId: 3 } as PlayerCard)).toBe("Player #3");
    expect(myName(email, { name: "", playerId: 0 } as PlayerCard)).toBe("Player");
  });

  it("says how the player signed in", () => {
    expect(signInText(null)).toBe("Your progress stays on this device");
    expect(signInText(email)).toBe("Signed in with email");
    expect(signInText(wallet)).toBe("Signed in with Adena");
    expect(accountLabel(null)).toBe("");
    expect(accountLabel(email)).toBe("ann@example.com");
    expect(accountLabel(wallet)).toBe("g1abcd…wxyz");
  });

  it("labels the shop with what is known", () => {
    expect(shopLabel(null, null)).toBe("Shop");
    expect(shopLabel({ nuggets: 40 } as ChallengesView, 5)).toBe("Shop, 40 nuggets, 5 diamonds");
  });

  it("fills the level bar and counts the challenges done", () => {
    expect(levelShare(null)).toBe(0);
    expect(levelShare({ levelXp: 25, nextLevelXp: 100 } as PlayerProfile)).toBe(0.25);
    expect(levelShare({ levelXp: 150, nextLevelXp: 100 } as PlayerProfile)).toBe(1);
    const daily = [
      { n: 3, of: 3 },
      { n: 1, of: 2 },
    ] as ChallengesView["daily"];
    expect(challengesDone({ daily } as ChallengesView)).toBe(1);
    expect(challengesDone(null)).toBe(0);
  });
});

import { describe, expect, it } from "vitest";
import {
  accountLabel,
  challengesDone,
  levelShare,
  myName,
  shopLabel,
  signInText,
} from "../../src/profile/headerText.ts";
import { challengesView, dailyChallenge, playerCard, playerProfile } from "../fixtures.ts";

const email = { kind: "email" as const, label: "ann@example.com" };
const wallet = { kind: "wallet" as const, label: "g1abcdefghijklmnopqrstuvwxyz" };

describe("the header's words", () => {
  it("names the player", () => {
    expect(myName(email, playerCard({ name: "ann", playerId: 3 }))).toBe("ann");
    expect(myName(null, null)).toBe("Guest");
    expect(myName(email, playerCard({ name: "", playerId: 3 }))).toBe("Player #3");
    expect(myName(email, playerCard({ name: "", playerId: 0 }))).toBe("Player");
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
    expect(shopLabel(challengesView({ nuggets: 40 }), 5)).toBe("Shop, 40 nuggets, 5 diamonds");
  });

  it("fills the level bar and counts the challenges done", () => {
    expect(levelShare(null)).toBe(0);
    expect(levelShare(playerProfile({ levelXp: 25, nextLevelXp: 100 }))).toBe(0.25);
    expect(levelShare(playerProfile({ levelXp: 150, nextLevelXp: 100 }))).toBe(1);
    const daily = [dailyChallenge({ n: 3, of: 3 }), dailyChallenge({ n: 1, of: 2 })];
    expect(challengesDone(challengesView({ daily }))).toBe(1);
    expect(challengesDone(null)).toBe(0);
  });
});

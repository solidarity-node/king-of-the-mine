import { describe, expect, it } from "vitest";
import { unlockText } from "../../src/home/welcomeText.ts";

describe("unlockText", () => {
  it("says when a race unlocks", () => {
    expect(unlockText(1, 1)).toBe("from the start");
    expect(unlockText(8, 3)).toBe("🔒 level 8");
    expect(unlockText(8, 8)).toBe("unlocked at 8");
  });
});

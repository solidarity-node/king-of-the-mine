import { afterEach, describe, expect, test, vi } from "vitest";
import { RateLimit } from "../../src/http/limits.ts";

describe("RateLimit", () => {
  afterEach(() => vi.useRealTimers());

  test("up to max uses per key in the window; a use given back or past the window frees a slot", () => {
    vi.useFakeTimers();
    const limit = new RateLimit(2, 1000);
    expect([limit.take("a"), limit.take("a"), limit.take("a"), limit.take("b")]).toEqual([true, true, false, true]);
    limit.giveBack("a");
    expect([limit.take("a"), limit.take("a")]).toEqual([true, false]);
    vi.advanceTimersByTime(1001);
    expect([limit.take("a"), limit.take("a"), limit.take("a")]).toEqual([true, true, false]);
  });
});

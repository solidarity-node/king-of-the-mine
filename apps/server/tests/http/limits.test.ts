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

  test("forgets a key once its last use left the window", () => {
    vi.useFakeTimers();
    const limit = new RateLimit(2, 1000);
    limit.take("a");
    limit.take("b");
    limit.giveBack("b");
    expect(limit.size).toBe(1);
    vi.advanceTimersByTime(500);
    limit.take("c");
    expect(limit.size).toBe(2);
    vi.advanceTimersByTime(600);
    limit.take("d");
    expect(limit.size).toBe(2); // "a" left the window; "c" did not
    vi.advanceTimersByTime(1000);
    limit.take("e");
    expect(limit.size).toBe(1);
  });
});

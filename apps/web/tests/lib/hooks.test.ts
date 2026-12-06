import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { laterTimers, pollEvery } from "../../src/lib/hooks.ts";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("pollEvery", () => {
  it("reads now, then at each interval, until stopped", async () => {
    const load = vi.fn(async () => 1);
    const seen: number[] = [];
    const stop = pollEvery(load, 1_000, (value) => seen.push(value));
    await vi.advanceTimersByTimeAsync(2_500);
    expect(load).toHaveBeenCalledTimes(3);
    stop();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(load).toHaveBeenCalledTimes(3);
    expect(seen).toEqual([1, 1, 1]);
  });

  it("reads once when the interval is null", async () => {
    const load = vi.fn(async () => 1);
    pollEvery(load, null, () => undefined);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("stops by itself once a value is the last one needed", async () => {
    let read = 0;
    const load = vi.fn(async () => ++read);
    pollEvery(
      load,
      3_000,
      () => undefined,
      () => (value) => value >= 2,
    );
    await vi.advanceTimersByTimeAsync(30_000);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("drops a value that comes after the stop, and keeps reading after an error", async () => {
    const seen: string[] = [];
    let calls = 0;
    const stop = pollEvery(
      async () => {
        calls++;
        if (calls === 1) throw new Error("offline");
        return "fresh";
      },
      1_000,
      (value) => seen.push(value),
    );
    await vi.advanceTimersByTimeAsync(1_000);
    expect(seen).toEqual(["fresh"]);
    const late = pollEvery(
      () => new Promise<string>((resolve) => setTimeout(() => resolve("late"), 500)),
      null,
      (value) => seen.push(value),
    );
    late();
    stop();
    await vi.advanceTimersByTimeAsync(1_000);
    expect(seen).toEqual(["fresh"]);
  });
});

describe("laterTimers", () => {
  it("runs a callback after its delay", () => {
    const { later } = laterTimers();
    const run = vi.fn();
    later(run, 650);
    vi.advanceTimersByTime(649);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it("drops the callbacks still waiting, as when the component goes", () => {
    const { later, dropAll } = laterTimers();
    const run = vi.fn();
    later(run, 1_000);
    later(run, 500);
    vi.advanceTimersByTime(500);
    dropAll();
    vi.advanceTimersByTime(1_000);
    expect(run).toHaveBeenCalledTimes(1);
  });
});

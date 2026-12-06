import { afterEach, describe, expect, it, vi } from "vitest";
import { onViewChange, setViewMode, viewMode } from "../../src/lib/view.ts";

function fakeStorage(start: Record<string, string> = {}) {
  const items = new Map(Object.entries(start));
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("view", () => {
  it("is the tablet until the player picks the phone", () => {
    vi.stubGlobal("localStorage", fakeStorage());
    expect(viewMode()).toBe("tablet");
    vi.stubGlobal("localStorage", fakeStorage({ "kingofthemine.view": "phone" }));
    expect(viewMode()).toBe("phone");
  });

  it("is the tablet when the storage is blocked", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    expect(viewMode()).toBe("tablet");
  });

  it("remembers a change, marks the page and tells the listeners", () => {
    const toggle = vi.fn();
    vi.stubGlobal("localStorage", fakeStorage());
    vi.stubGlobal("document", { documentElement: { classList: { toggle } } });
    const heard: string[] = [];
    const stop = onViewChange((view) => heard.push(view));
    setViewMode("phone");
    expect(viewMode()).toBe("phone");
    expect(toggle).toHaveBeenLastCalledWith("view-tablet", false);
    stop();
    setViewMode("tablet");
    expect(heard).toEqual(["phone"]);
    expect(toggle).toHaveBeenLastCalledWith("view-tablet", true);
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AUTO_REFRESH_MS, startAutoRefresh } from "@/lib/auto-refresh";

function fakeDocument() {
  const target = new EventTarget();
  return Object.assign(target, { visibilityState: "visible" as DocumentVisibilityState });
}

describe("startAutoRefresh", () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it("refreshes on each interval while visible", () => {
    const refresh = vi.fn();
    const stop = startAutoRefresh(fakeDocument(), refresh);
    vi.advanceTimersByTime(AUTO_REFRESH_MS * 2);
    expect(refresh).toHaveBeenCalledTimes(2);
    stop();
  });

  it("pauses while hidden and refreshes on return", () => {
    const doc = fakeDocument(), refresh = vi.fn();
    const stop = startAutoRefresh(doc, refresh);
    doc.visibilityState = "hidden";
    vi.advanceTimersByTime(AUTO_REFRESH_MS * 3);
    expect(refresh).not.toHaveBeenCalled();
    doc.visibilityState = "visible";
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });

  it("stops the timer and listener on cleanup", () => {
    const doc = fakeDocument(), refresh = vi.fn();
    startAutoRefresh(doc, refresh)();
    vi.advanceTimersByTime(AUTO_REFRESH_MS * 2);
    doc.dispatchEvent(new Event("visibilitychange"));
    expect(refresh).not.toHaveBeenCalled();
  });
});

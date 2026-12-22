import { afterEach, describe, expect, it, vi } from "vitest";
import { businessDateKey, businessDayBounds, endOfBusinessDateKey, nextBusinessDateKey, previousBusinessDateKey, startOfBusinessDateKey, startOfBusinessDay } from "../src/lib/business-calendar";

describe("Palestine business calendar", () => {
  afterEach(() => vi.useRealTimers());

  it("uses Palestine winter midnight independent of the process timezone", () => {
    const now = new Date("2026-12-22T12:00:00.000Z");
    expect(businessDateKey(now)).toBe("2026-12-22");
    expect(startOfBusinessDay(now).toISOString()).toBe("2026-12-21T22:00:00.000Z");
  });

  it("uses Palestine summer midnight after the daylight-saving offset", () => {
    const now = new Date("2026-07-01T12:00:00.000Z");
    expect(businessDateKey(now)).toBe("2026-07-01");
    expect(startOfBusinessDay(now).toISOString()).toBe("2026-06-30T21:00:00.000Z");
  });
  it("resolves a local date key to its Palestine midnight without relying on host timezone", () => {
    expect(startOfBusinessDateKey("2026-07-01").toISOString()).toBe("2026-06-30T21:00:00.000Z");
    expect(() => startOfBusinessDateKey("2026-02-30")).toThrow("INVALID_BUSINESS_DATE");
  });
  it("uses the next local midnight for expiry and inclusive business-day ends", () => {
    expect(endOfBusinessDateKey("2026-12-22").toISOString()).toBe("2026-12-22T21:59:59.999Z");
    expect(nextBusinessDateKey("2026-12-31")).toBe("2027-01-01");
  });

  it("builds consecutive local business-day bounds across month end", () => {
    const bounds = businessDayBounds(new Date("2026-12-31T18:00:00.000Z"));
    expect(bounds.start.toISOString()).toBe("2026-12-30T22:00:00.000Z");
    expect(bounds.end.toISOString()).toBe("2026-12-31T22:00:00.000Z");
  });

  it("moves activity streaks by calendar date rather than server-local Date.setDate", () => {
    expect(previousBusinessDateKey("2027-01-01")).toBe("2026-12-31");
    expect(previousBusinessDateKey("2026-03-01")).toBe("2026-02-28");
  });
});

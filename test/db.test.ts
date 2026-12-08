import { describe, expect, it } from "vitest";
import { computeReminderTimestamps, defaultStartBy } from "../src/db";

describe("computeReminderTimestamps", () => {
  it("returns only future reminders in T-14d..T-3h order", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    const due = "2026-12-10T00:00:00Z"; // 9 days away -> T-14d is in the past

    const timestamps = computeReminderTimestamps(due, now);
    expect(timestamps).toEqual([
      "2026-12-03T00:00:00.000Z", // T-7d
      "2026-12-07T00:00:00.000Z", // T-3d
      "2026-12-09T00:00:00.000Z", // T-1d
      "2026-12-09T21:00:00.000Z", // T-3h
    ]);
  });

  it("throws on invalid ISO date", () => {
    expect(() => computeReminderTimestamps("not-a-date")).toThrow();
  });
});

describe("defaultStartBy", () => {
  it("uses 7 days lead for tasks >= 180 minutes", () => {
    const now = Date.parse("2026-12-01T00:00:00Z");
    const due = "2026-12-20T00:00:00Z";
    expect(defaultStartBy(due, 240, now)).toBe("2026-12-13T00:00:00.000Z");
  });

  it("clamps start_by to now if due date is closer than lead time", () => {
    const now = Date.parse("2026-12-19T00:00:00Z");
    const due = "2026-12-20T00:00:00Z";
    expect(defaultStartBy(due, 60, now)).toBe("2026-12-19T00:00:00.000Z");
  });
});

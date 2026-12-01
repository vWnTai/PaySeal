import { describe, expect, it } from "vitest";
import { periodError, periodLabel, periodQuery, presetPeriod } from "./period";

const today = new Date(2026, 11, 1); // 01/12/2026

describe("presetPeriod", () => {
  it("builds calendar periods ending today", () => {
    expect(presetPeriod("thisMonth", today)).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(presetPeriod("lastMonth", today)).toEqual({ from: "2026-11-01", to: "2026-11-30" });
    expect(presetPeriod("last30", today)).toEqual({ from: "2026-11-02", to: "2026-12-01" });
    expect(presetPeriod("thisQuarter", today)).toEqual({ from: "2026-10-01", to: "2026-12-01" });
    expect(presetPeriod("thisYear", today)).toEqual({ from: "2026-01-01", to: "2026-12-01" });
  });

  it("crosses the year boundary for last month", () => {
    expect(presetPeriod("lastMonth", new Date(2027, 0, 15))).toEqual({
      from: "2026-12-01",
      to: "2026-12-31",
    });
  });
});

describe("periodError", () => {
  it("matches the backend limits", () => {
    expect(periodError({ from: "2026-12-01", to: "2026-12-01" })).toBeNull();
    expect(periodError({ from: "2026-12-10", to: "2026-12-01" })).toMatch(/sau hoặc trùng/);
    expect(periodError({ from: "2025-12-01", to: "2026-12-01" })).toBeNull(); // 365 ngày
    expect(periodError({ from: "2025-01-01", to: "2026-12-31" })).toMatch(/366/);
    expect(periodError({ from: "", to: "2026-12-01" })).toMatch(/Chọn đủ/);
  });
});

describe("formatting", () => {
  it("builds the API query and a readable label", () => {
    const period = { from: "2026-11-01", to: "2026-11-30" };
    expect(periodQuery(period)).toBe("date_from=2026-11-01&date_to=2026-11-30");
    expect(periodLabel(period)).toBe("1/11/2026 – 30/11/2026");
  });
});

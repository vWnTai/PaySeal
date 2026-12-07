import { describe, expect, it } from "vitest";
import {
  compactMoney,
  monthlyTotals,
  niceMax,
  pipeline,
  summarize,
  tierOf,
  tiers,
} from "./dashboard";

const now = new Date(2026, 11, 15); // 15/12/2026
const at = (y: number, m: number, d = 10) => new Date(y, m, d).toISOString();
const future = at(2027, 0);
const past = at(2026, 0);

function p(status: string, amount: number, created: string, expires = future, currency = "VND") {
  return { status, amount_minor: amount, currency, created_at: created, expires_at: expires };
}

const items = [
  p("SIGNED", 28_500_000, at(2026, 11)),
  p("SIGNED", 5_000_000, at(2026, 11), past), // đã ký nhưng hết hạn
  p("PENDING_APPROVAL", 100_000_000, at(2026, 10)),
  p("DRAFT", 2_000_000, at(2026, 11)),
  p("REVOKED", 5_000_000, at(2026, 9)),
  p("REJECTED", 150_000_000, at(2026, 9)),
];

describe("tierOf", () => {
  it("matches backend policy boundaries", () => {
    expect(tierOf(9_999_999)).toBe(1);
    expect(tierOf(10_000_000)).toBe(2);
    expect(tierOf(100_000_000)).toBe(2);
    expect(tierOf(100_000_001)).toBe(3);
  });
});

describe("summarize", () => {
  it("counts only unexpired signed requests as active", () => {
    const s = summarize(items, now);
    expect(s.activeCount).toBe(1);
    expect(s.activeValue).toBe(28_500_000);
    expect(s.pendingCount).toBe(1);
    expect(s.pendingValue).toBe(100_000_000);
    expect(s.monthCount).toBe(3);
    expect(s.previousMonthCount).toBe(1);
    expect(s.closedCount).toBe(2);
  });
});

describe("monthlyTotals", () => {
  it("returns six months ending this month and skips closed requests", () => {
    const months = monthlyTotals(items, now);
    expect(months).toHaveLength(6);
    expect(months[0].short).toBe("T7");
    expect(months[5]).toMatchObject({ short: "T12", signed: 33_500_000, open: 2_000_000 });
    expect(months[4]).toMatchObject({ short: "T11", signed: 0, open: 100_000_000 });
    expect(months[3]).toMatchObject({ short: "T10", signed: 0, open: 0 });
  });

  it("crosses the year boundary", () => {
    expect(monthlyTotals([], new Date(2027, 1, 1)).map((m) => m.short)).toEqual([
      "T9",
      "T10",
      "T11",
      "T12",
      "T1",
      "T2",
    ]);
  });
});

describe("pipeline and tiers", () => {
  it("counts requests per stage", () => {
    expect(pipeline(items).map((s) => s.count)).toEqual([1, 1, 0, 2]);
  });

  it("groups VND requests by control tier", () => {
    const result = tiers([...items, p("DRAFT", 50_000_000, at(2026, 11), future, "USD")]);
    expect(result.map((t) => t.count)).toEqual([3, 2, 1]);
  });
});

describe("formatting", () => {
  it("rounds the axis up to a nice value", () => {
    expect(niceMax(0)).toBe(0);
    expect(niceMax(33_500_000)).toBe(50_000_000);
    expect(niceMax(100_000_000)).toBe(100_000_000);
    expect(niceMax(120_000_000)).toBe(200_000_000);
  });

  it("shortens money amounts", () => {
    expect(compactMoney(28_500_000)).toBe("28,5 tr");
    expect(compactMoney(1_200_000_000)).toBe("1,2 tỷ");
    expect(compactMoney(0)).toBe("0");
  });
});

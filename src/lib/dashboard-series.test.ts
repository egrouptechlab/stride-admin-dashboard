import { describe, expect, it } from "vitest";
import {
  bucketLabel,
  countChange,
  formatSeconds,
  moneyChange,
  moneyLineColumns,
  rateChange,
  rateLineColumns,
  smallSample,
  topCurrency,
} from "./dashboard-series";

// Shared by the collections (COL-08) and payouts (PAY-11) dashboards: the BFF counts, sums and
// rates; these only label, align and compare what it sent.

const money = (amount: string, currency = "KES", count = 1) => ({ currency, count, amount });

describe("dashboard series", () => {
  it("labels buckets in East Africa Time: hours, days and weeks", () => {
    expect(bucketLabel("2026-11-12T06:00:00.000Z", "hour")).toBe("09:00");
    expect(bucketLabel("2026-11-11T21:00:00.000Z", "day")).toBe("12 Nov");
    expect(bucketLabel("2026-06-28T21:00:00.000Z", "week")).toBe("w/c 29 Jun");
  });

  it("charts the currency with most payments, or none when there is no money", () => {
    const buckets = [{ money: [money("50000", "UGX"), money("2500", "KES", 2)] }];
    expect(topCurrency(buckets, (bucket) => bucket.money)).toBe("KES");
    expect(topCurrency([{ money: [] }], (bucket) => bucket.money)).toBeNull();
  });

  it("lines up this period's money with the previous period's, bucket by bucket, exactly", () => {
    const current = [
      { start: "2026-11-11T21:00:00.000Z", money: [money("9007199254740993")] },
      { start: "2026-11-12T21:00:00.000Z", money: [] },
    ];
    const previous = [
      { start: "2026-11-09T21:00:00.000Z", money: [money("1200"), money("5", "UGX")] },
      { start: "2026-11-10T21:00:00.000Z", money: [] },
    ];
    expect(moneyLineColumns(current, previous, "day", "KES", (bucket) => bucket.money)).toEqual([
      {
        label: "12 Nov",
        start: "2026-11-11T21:00:00.000Z",
        // Only the line's height; what is shown is formatted from the exact string.
        amount: Number("9007199254740993"),
        display: "KES 9,007,199,254,740,993",
        previous: 1200,
        previousDisplay: "KES 1,200",
      },
      {
        label: "13 Nov",
        start: "2026-11-12T21:00:00.000Z",
        amount: 0,
        display: "KES 0",
        previous: 0,
        previousDisplay: "KES 0",
      },
    ]);
  });

  it("draws a rate per bucket as a percentage, leaving a gap where nothing ended", () => {
    const buckets = [
      { start: "2026-11-11T21:00:00.000Z", rate: 7550 },
      { start: "2026-11-12T21:00:00.000Z", rate: null },
    ];
    expect(rateLineColumns(buckets, "day", (bucket) => bucket.rate)).toEqual([
      { label: "12 Nov", start: "2026-11-11T21:00:00.000Z", rate: 75.5 },
      { label: "13 Nov", start: "2026-11-12T21:00:00.000Z", rate: null },
    ]);
  });

  it("compares money with the previous period in exact percent, beyond 2^53 too", () => {
    expect(moneyChange("182500", "151000")).toEqual({ direction: "up", text: "+20.9%" });
    expect(moneyChange("90000", "120000")).toEqual({ direction: "down", text: "−25.0%" });
    expect(moneyChange("5000", "5000")).toEqual({ direction: "flat", text: "0.0%" });
    expect(moneyChange("18014398509481986", "9007199254740993")).toEqual({
      direction: "up",
      text: "+100.0%",
    });
    expect(moneyChange("5000", "0")).toEqual({ direction: "up", text: "New this period" });
    expect(moneyChange("0", "0")).toBeNull();
    expect(moneyChange("5000", undefined)).toBeNull();
  });

  it("compares counts the same way", () => {
    expect(countChange(12, 10)).toEqual({ direction: "up", text: "+20.0%" });
  });

  it("compares rates in percentage points, and not at all when either has nothing ended", () => {
    expect(rateChange(8333, 7750)).toEqual({ direction: "up", text: "+5.8 pts" });
    expect(rateChange(7000, 7500)).toEqual({ direction: "down", text: "−5.0 pts" });
    expect(rateChange(7000, null)).toBeNull();
    expect(rateChange(null, 7000)).toBeNull();
  });

  it("labels a sample under 20 as small", () => {
    expect(smallSample(19)).toBe(true);
    expect(smallSample(20)).toBe(false);
  });

  it("writes times in seconds, minutes or hours", () => {
    expect(formatSeconds(41)).toBe("41 s");
    expect(formatSeconds(380)).toBe("6 min 20 s");
    expect(formatSeconds(3600)).toBe("1 h");
    expect(formatSeconds(7500)).toBe("2 h 5 min");
    expect(formatSeconds(null)).toBe("—");
  });
});

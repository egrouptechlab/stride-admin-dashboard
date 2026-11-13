import { describe, expect, it } from "vitest";
import {
  formatSeconds,
  paidColumns,
  paidCurrency,
  payoutColumns,
  smallSample,
} from "./dashboard-charts";

const bucket = (
  start: string,
  payouts: number,
  succeeded: number,
  failed: number,
  paid: { currency: string; count: number; amount: string }[] = []
) => ({ start, payouts, succeeded, failed, paid });

describe("payouts dashboard charts (contract → Payouts dashboard → Analytics fields)", () => {
  it("counts a bucket's in-flight payouts as those neither succeeded nor ended unpaid", () => {
    expect(payoutColumns([bucket("2026-11-11T21:00:00.000Z", 6, 3, 1)], "day")).toEqual([
      { label: "12 Nov", start: "2026-11-11T21:00:00.000Z", succeeded: 3, inFlight: 2, failed: 1 },
    ]);
  });

  it("charts the currency with most payouts paid, and only that currency's money, exactly", () => {
    const buckets = [
      bucket("2026-11-11T21:00:00.000Z", 3, 3, 0, [
        { currency: "UGX", count: 1, amount: "900000" },
        { currency: "KES", count: 2, amount: "9007199254740993" },
      ]),
      bucket("2026-11-12T21:00:00.000Z", 0, 0, 0),
    ];
    expect(paidCurrency(buckets)).toBe("KES");
    expect(paidColumns(buckets, "day", "KES")).toEqual([
      {
        label: "12 Nov",
        start: "2026-11-11T21:00:00.000Z",
        // Only the bar's height; the figure shown is formatted from the exact string.
        amount: Number("9007199254740993"),
        display: "KES 9,007,199,254,740,993",
      },
      { label: "13 Nov", start: "2026-11-12T21:00:00.000Z", amount: 0, display: "KES 0" },
    ]);
    expect(paidCurrency([bucket("2026-11-11T21:00:00.000Z", 1, 0, 1)])).toBeNull();
  });

  it("labels a sample under 20 as small", () => {
    expect(smallSample(19)).toBe(true);
    expect(smallSample(20)).toBe(false);
  });

  it("writes completion times in seconds, minutes or hours", () => {
    expect(formatSeconds(41)).toBe("41 s");
    expect(formatSeconds(380)).toBe("6 min 20 s");
    expect(formatSeconds(3600)).toBe("1 h");
    expect(formatSeconds(7500)).toBe("2 h 5 min");
    expect(formatSeconds(null)).toBe("—");
  });
});

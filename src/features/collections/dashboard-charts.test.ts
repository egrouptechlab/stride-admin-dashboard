import { describe, expect, it } from "vitest";
import { bucketLabel, chartCurrency, moneyColumns, requestColumns } from "./dashboard-charts";

const bucket = (start: string, requests: number, paid: number, failed: number, amount = "0") => ({
  start,
  requests,
  paid,
  failed,
  received: amount === "0" ? [] : [{ currency: "KES", count: 1, amount }],
});

describe("collections dashboard charts (contract → Analytics fields)", () => {
  it("labels buckets in East Africa Time: hours, days and weeks", () => {
    expect(bucketLabel("2026-11-12T06:00:00.000Z", "hour")).toBe("09:00");
    expect(bucketLabel("2026-11-11T21:00:00.000Z", "day")).toBe("12 Nov");
    expect(bucketLabel("2026-06-28T21:00:00.000Z", "week")).toBe("w/c 29 Jun");
  });

  it("counts a bucket's pending requests as those neither paid nor ended unpaid", () => {
    expect(requestColumns([bucket("2026-11-11T21:00:00.000Z", 5, 2, 1)], "day")).toEqual([
      { label: "12 Nov", start: "2026-11-11T21:00:00.000Z", paid: 2, pending: 2, failed: 1 },
    ]);
  });

  it("charts the currency with most payments, and only that currency's money", () => {
    const buckets = [
      {
        ...bucket("2026-11-11T21:00:00.000Z", 0, 0, 0),
        received: [
          { currency: "UGX", count: 1, amount: "50000" },
          { currency: "KES", count: 2, amount: "2500" },
        ],
      },
      bucket("2026-11-12T21:00:00.000Z", 0, 0, 0, "12500"),
    ];
    expect(chartCurrency(buckets)).toBe("KES");
    expect(moneyColumns(buckets, "day", "KES")).toEqual([
      { label: "12 Nov", start: "2026-11-11T21:00:00.000Z", amount: 2500, display: "KES 2,500" },
      { label: "13 Nov", start: "2026-11-12T21:00:00.000Z", amount: 12500, display: "KES 12,500" },
    ]);
    expect(chartCurrency([bucket("2026-11-11T21:00:00.000Z", 0, 0, 0)])).toBeNull();
  });
});

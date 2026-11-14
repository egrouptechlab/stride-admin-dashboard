import { describe, expect, it } from "vitest";
import {
  inTransitTile,
  netRevenueChange,
  revenueHref,
  revenueTiles,
  type FinanceDashboard,
  type InTransitRow,
  type RevenueRow,
} from "./dashboard";

// FIN-09 (contract → Finance dashboard): which figures the tiles show and how net revenue is
// compared. The BFF sums everything; these only choose and compare what it sent.

const row = (currency: string, fees: string, net: string): RevenueRow => ({
  currency,
  collectionFees: fees,
  payoutFees: "0",
  fees,
  providerCharges: String(BigInt(fees) - BigInt(net)),
  netRevenue: net,
  matchesLedger: true,
});

const transit = (currency: string, leftOver: string, openSweeps: number): InTransitRow => ({
  currency,
  leftOver,
  leftOverSince: leftOver === "0" ? null : "2026-11-12T10:00:00Z",
  openSweeps,
  openAmount: openSweeps ? "200000" : "0",
  oldestOpenSince: openSweeps ? "2026-11-14T06:00:00Z" : null,
});

function dashboard(revenue: RevenueRow[], previous: RevenueRow[]): FinanceDashboard {
  return {
    checkedAt: "2026-11-14T09:00:00Z",
    revenue,
    series: { unit: "hour", buckets: [] },
    previous: {
      from: "2026-11-12T21:00:00Z",
      to: "2026-11-13T21:00:00Z",
      revenue: previous,
      series: { buckets: [] },
    },
    reconciliation: { breaks: 0, checks: [] },
    adjustments: { waiting: 0, oldestPreparedAt: null },
    expiredHolds: { count: 0, held: [], oldestExpiredAt: null },
    inTransit: [],
  };
}

describe("net revenue against the previous period", () => {
  it("is a percentage against a previous net revenue above zero", () => {
    expect(netRevenueChange("110", "100")).toEqual({ direction: "up", text: "+10.0%" });
    expect(netRevenueChange("90", "100")).toEqual({ direction: "down", text: "−10.0%" });
  });

  it("shows a fall into a loss as a fall of more than 100%", () => {
    expect(netRevenueChange("-50", "100")).toEqual({ direction: "down", text: "−150.0%" });
  });

  it("has no change against nothing, zero or a loss: a percentage of those means nothing", () => {
    expect(netRevenueChange("100", undefined)).toBeNull();
    expect(netRevenueChange("100", "0")).toBeNull();
    expect(netRevenueChange("100", "-40")).toBeNull();
    expect(netRevenueChange("-100", "-40")).toBeNull();
  });

  it("compares amounts beyond 2^53 exactly", () => {
    expect(netRevenueChange("9007199254740993", "9007199254740992")).toEqual({
      direction: "up",
      text: "+0.0%",
    });
  });
});

describe("revenue tiles", () => {
  it("show the BFF's first currency, against the same currency before", () => {
    const tiles = revenueTiles(
      dashboard(
        [row("KES", "67350", "66129"), row("USD", "40", "35")],
        [row("USD", "10", "10"), row("KES", "60000", "59000")]
      )
    );
    expect(tiles.main?.currency).toBe("KES");
    expect(tiles.before?.netRevenue).toBe("59000");
    expect(tiles.others).toEqual(["USD"]);
  });

  it("have no main figure and no comparison when nothing was earned or charged", () => {
    const tiles = revenueTiles(dashboard([], [row("KES", "100", "100")]));
    expect(tiles.main).toBeNull();
    expect(tiles.before).toBeUndefined();
    expect(tiles.others).toEqual([]);
  });

  it("have no comparison when the currency had nothing before", () => {
    expect(revenueTiles(dashboard([row("KES", "100", "90")], [])).before).toBeUndefined();
  });

  it("open revenue and costs for the dashboard's period", () => {
    expect(revenueHref({ fromDay: "2026-11-01", toDay: "2026-11-14" })).toBe(
      "/finance/revenue?from=2026-11-01&to=2026-11-14"
    );
  });
});

describe("the in-transit tile", () => {
  it("shows a currency with money left over first: no open sweep explains it", () => {
    const tile = inTransitTile([transit("KES", "0", 2), transit("USD", "15", 0)]);
    expect(tile.row?.currency).toBe("USD");
    expect(tile.others.map((item) => item.currency)).toEqual(["KES"]);
  });

  it("then one with sweeps on their way, then the BFF's first", () => {
    expect(inTransitTile([transit("KES", "0", 0), transit("USD", "0", 1)]).row?.currency).toBe(
      "USD"
    );
    expect(inTransitTile([transit("KES", "0", 0), transit("USD", "0", 0)]).row?.currency).toBe(
      "KES"
    );
  });

  it("treats a negative left-over (more landed than was on its way) as left over", () => {
    expect(inTransitTile([transit("KES", "0", 1), transit("USD", "-20", 0)]).row?.currency).toBe(
      "USD"
    );
  });

  it("is empty without a float-in-transit account", () => {
    expect(inTransitTile([])).toEqual({ row: null, others: [] });
  });
});

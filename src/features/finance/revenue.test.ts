import { describe, expect, it } from "vitest";
import { revenueBreaks, revenueCsv, revenuePeriod, type RevenueReport } from "./revenue";

// FIN-08 (contract → Revenue and costs): the period it opens on, the breaks against the ledger,
// and the CSV built from the BFF's rows.

describe("the period (decided 2026-11-14: this month to date, EAT)", () => {
  it("opens on the 1st of the current EAT month to today", () => {
    // 22:30 UTC on the 14th is 01:30 on the 15th in Nairobi.
    expect(revenuePeriod(undefined, undefined, new Date("2026-11-14T22:30:00Z"))).toEqual({
      fromDay: "2026-11-01",
      toDay: "2026-11-15",
    });
    // 21:30 UTC on 30 November is already 1 December in Nairobi: a new month.
    expect(revenuePeriod(undefined, undefined, new Date("2026-11-30T21:30:00Z"))).toEqual({
      fromDay: "2026-12-01",
      toDay: "2026-12-01",
    });
  });

  it("keeps a valid range and falls back for a malformed, reversed or over-a-year one", () => {
    const now = new Date("2026-11-14T09:00:00Z");
    const fallback = { fromDay: "2026-11-01", toDay: "2026-11-14" };
    expect(revenuePeriod("2026-10-01", "2026-10-31", now)).toEqual({
      fromDay: "2026-10-01",
      toDay: "2026-10-31",
    });
    expect(revenuePeriod("2026-10-31", "2026-10-01", now)).toEqual(fallback);
    expect(revenuePeriod("31/10/2026", "2026-11-01", now)).toEqual(fallback);
    expect(revenuePeriod("2025-01-01", "2026-11-14", now)).toEqual(fallback);
    expect(revenuePeriod("2025-11-14", "2026-11-14", now)).toEqual({
      fromDay: "2025-11-14",
      toDay: "2026-11-14",
    });
  });
});

const report: RevenueReport = {
  from: "2026-10-31T21:00:00Z",
  to: "2026-11-14T21:00:00Z",
  checkedAt: "2026-11-14T09:00:00Z",
  collectionFees: [
    {
      merchant: { id: 1, name: "Acme Traders" },
      service: { id: 3, code: "SALES" },
      currency: "KES",
      count: 412,
      amount: "8240000",
      fees: "61800",
    },
  ],
  payoutFees: [
    {
      merchant: { id: 4, name: "=Mama Mboga" },
      destinationType: "MOBILE_MONEY",
      currency: "KES",
      count: 37,
      amount: "2210000",
      fees: "5550",
    },
  ],
  providerCharges: [
    {
      provider: { id: 2, name: "M-Pesa B2C" },
      rail: "MOBILE_MONEY",
      currency: "KES",
      count: 37,
      charges: "1221",
    },
  ],
  totals: [
    {
      currency: "KES",
      collectionFees: "61800",
      payoutFees: "5550",
      fees: "67350",
      providerCharges: "1221",
      netRevenue: "66129",
      ledgerFeeRevenue: "67200",
      feeDifference: "150",
      ledgerProviderExpense: "1221",
      chargeDifference: "0",
    },
    {
      currency: "UGX",
      collectionFees: "0",
      payoutFees: "0",
      fees: "0",
      providerCharges: "300",
      netRevenue: "-300",
      ledgerFeeRevenue: "0",
      feeDifference: "0",
      ledgerProviderExpense: "0",
      chargeDifference: "300",
    },
  ],
};

describe("breaks against the ledger (spec FIN-08)", () => {
  it("lists every non-zero difference, fees and provider charges apart", () => {
    expect(revenueBreaks(report.totals)).toEqual([
      {
        currency: "KES",
        kind: "FEES",
        records: "67350",
        ledger: "67200",
        difference: "150",
        account: "FEE_REVENUE",
      },
      {
        currency: "UGX",
        kind: "PROVIDER_CHARGES",
        records: "300",
        ledger: "0",
        difference: "300",
        account: "PROVIDER_FEE_EXPENSE",
      },
    ]);
  });

  it("is empty when the records and the ledger agree", () => {
    expect(revenueBreaks([{ ...report.totals[0], feeDifference: "0" }])).toEqual([]);
  });
});

describe("the CSV", () => {
  it("has one line per row of each table, amounts exact, cells safe from formulas", () => {
    const lines = revenueCsv(report).split("\r\n");
    expect(lines[0]).toBe(
      '"Kind","Merchant or provider","Service, destination or rail","Currency","Count","Amount","Fees or charges"'
    );
    expect(lines.slice(1)).toEqual([
      '"Collection fee","Acme Traders","SALES","KES","412","8240000","61800"',
      `"Payout fee","'=Mama Mboga","Mobile money","KES","37","2210000","5550"`,
      '"Provider charge","M-Pesa B2C","Mobile money","KES","37","","1221"',
    ]);
  });
});

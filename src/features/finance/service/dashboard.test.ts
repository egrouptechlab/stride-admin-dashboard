import { describe, expect, it } from "vitest";
import {
  financeAttention,
  floatCurrencies,
  clearingCurrencies,
  ledgerBreaksColumns,
  merchantBalanceCurrencies,
  revenueCurrencies,
  topChargeTypes,
} from "./dashboard";
import type { ChargeTypeRevenue, FinanceDashboard, RevenueTotals } from "./model";

const totals = (currency: string, feeRevenue: string): RevenueTotals => ({
  currency,
  feeRevenue,
  providerFeeExpense: "0.00",
  netRevenue: feeRevenue,
  exciseDuty: "0.00",
  partnerCommission: "0.00",
});

const quiet: FinanceDashboard["waiting"] = {
  openFindings: {},
  recentDrops: 0,
  parkedForwards: 0,
  oldActiveHolds: { count: 0, amountByCurrency: [], oldestCreatedAt: null },
  unsentReversalResults: 0,
  ledgerBreaks: 0,
  ledgerBreaksByCheck: {
    trialBalanceBreaks: 0,
    unbalancedEntries: 0,
    balanceMismatches: 0,
    reservedMismatches: 0,
  },
  pendingRefunds: 0,
  pendingPlatformPayments: 0,
  pendingAdjustments: 0,
};
const quietBalances: FinanceDashboard["merchantBalances"] = {
  totalsByStatus: {},
  availableByCurrency: [],
  reservedByCurrency: [],
  totalByCurrency: [],
};
const quietFloat: FinanceDashboard["floatPosition"] = {
  floatByCurrency: [],
  clearingByCurrency: [],
  staleFloatAccounts: 0,
  staleClearingAccounts: 0,
};
const dashboard = (
  waiting: Partial<FinanceDashboard["waiting"]>,
  merchantBalances: Partial<FinanceDashboard["merchantBalances"]> = {},
  floatPosition: Partial<FinanceDashboard["floatPosition"]> = {}
) =>
  ({
    waiting: { ...quiet, ...waiting },
    merchantBalances: { ...quietBalances, ...merchantBalances },
    floatPosition: { ...quietFloat, ...floatPosition },
  }) as FinanceDashboard;

describe("finance dashboard: what waits", () => {
  it("waits on nothing when every count is zero", () => {
    expect(financeAttention(dashboard({})).filter((item) => item.waiting)).toEqual([]);
  });

  it("counts open findings across rules and names each rule with its count", () => {
    const findings = financeAttention(
      dashboard({
        openFindings: {
          DRIFT: { count: 2, oldestFirstSeenAt: "2026-12-05T10:00:00Z" },
          NO_PROVIDER_BALANCE: { count: 1, oldestFirstSeenAt: "2026-12-06T10:00:00Z" },
          LEDGER_BEHIND: { count: 0, oldestFirstSeenAt: null },
        },
      })
    ).find((item) => item.id === "findings")!;
    expect(findings.value).toBe(3);
    expect(findings.waiting).toBe(true);
    expect(findings.detail).toMatch(/^Drift 2, No provider balance 1; the oldest first seen /);
  });

  it("shows old holds' money per currency as the service summed it, never added across", () => {
    const holds = financeAttention(
      dashboard({
        oldActiveHolds: {
          count: 4,
          amountByCurrency: [
            { currency: "KES", amount: "250000.00" },
            { currency: "USD", amount: "120.50" },
          ],
          oldestCreatedAt: null,
        },
      })
    ).find((item) => item.id === "holds")!;
    expect(holds.detail).toBe("KES 250,000 and USD 120.50");
  });

  it("names an age past a week as its date, the month still capitalised", () => {
    const holds = financeAttention(
      dashboard({
        oldActiveHolds: { count: 1, amountByCurrency: [], oldestCreatedAt: "2026-10-01T10:00:00Z" },
      })
    ).find((item) => item.id === "holds")!;
    expect(holds.detail).toMatch(/^the oldest held \d{2} Oct 2026$/);
  });

  it("shows refunds waiting for a second approval, linked to the refunds queue", () => {
    const item = financeAttention(dashboard({ pendingRefunds: 3 })).find(
      (row) => row.id === "pendingRefunds"
    )!;
    expect(item.value).toBe(3);
    expect(item.waiting).toBe(true);
    expect(item.href).toBe("/finance/refunds");
  });

  it("shows platform payments waiting for a second approval, linked to their queue", () => {
    const item = financeAttention(dashboard({ pendingPlatformPayments: 2 })).find(
      (row) => row.id === "pendingPlatformPayments"
    )!;
    expect(item.value).toBe(2);
    expect(item.waiting).toBe(true);
    expect(item.href).toBe("/finance/platform-payments");
  });

  it("shows adjustments waiting for a second approval, linked to their queue", () => {
    const item = financeAttention(dashboard({ pendingAdjustments: 5 })).find(
      (row) => row.id === "pendingAdjustments"
    )!;
    expect(item.value).toBe(5);
    expect(item.waiting).toBe(true);
    expect(item.href).toBe("/finance/adjustments");
  });

  it("shows merchants frozen, linked to the filtered balances list", () => {
    const item = financeAttention(
      dashboard({}, { totalsByStatus: { ACTIVE: 40, FROZEN: 2 } })
    ).find((row) => row.id === "frozenMerchants")!;
    expect(item.value).toBe(2);
    expect(item.waiting).toBe(true);
    expect(item.href).toBe("/finance/balances?status=FROZEN");
  });

  it("does not wait on frozen merchants when there are none", () => {
    const item = financeAttention(dashboard({}, { totalsByStatus: { ACTIVE: 40 } })).find(
      (row) => row.id === "frozenMerchants"
    )!;
    expect(item.value).toBe(0);
    expect(item.waiting).toBe(false);
  });

  it("shows stale provider balances, summed across float and clearing, linked to the float screen", () => {
    const item = financeAttention(
      dashboard({}, {}, { staleFloatAccounts: 1, staleClearingAccounts: 2 })
    ).find((row) => row.id === "staleProviderBalances")!;
    expect(item.value).toBe(3);
    expect(item.waiting).toBe(true);
    expect(item.href).toBe("/finance/float");
  });

  it("does not wait on stale provider balances when every account reported recently", () => {
    const item = financeAttention(dashboard({}, {}, {})).find(
      (row) => row.id === "staleProviderBalances"
    )!;
    expect(item.value).toBe(0);
    expect(item.waiting).toBe(false);
  });
});

describe("finance dashboard: breaks by check", () => {
  it("names each of the ledger's own checks with its count", () => {
    const columns = ledgerBreaksColumns(
      dashboard({
        ledgerBreaksByCheck: {
          trialBalanceBreaks: 1,
          unbalancedEntries: 2,
          balanceMismatches: 3,
          reservedMismatches: 4,
        },
      })
    );
    expect(columns).toEqual([
      { key: "trialBalance", label: "Trial balance", value: 1 },
      { key: "unbalancedEntries", label: "Unbalanced entries", value: 2 },
      { key: "balanceMismatches", label: "Balance mismatches", value: 3 },
      { key: "reservedMismatches", label: "Reserved vs holds", value: 4 },
    ]);
  });
});

describe("finance dashboard: which currency leads", () => {
  it("leads with the largest fee revenue, compared exactly", () => {
    const pick = revenueCurrencies({
      revenue: [totals("USD", "999.99"), totals("KES", "90071992547409931.00")],
      previousRevenue: [totals("KES", "10.00")],
    });
    expect(pick.main?.currency).toBe("KES");
    expect(pick.before?.feeRevenue).toBe("10.00");
    expect(pick.others).toEqual(["USD"]);
  });

  it("falls back to the previous period's currency when nothing moved now", () => {
    const pick = revenueCurrencies({ revenue: [], previousRevenue: [totals("KES", "5.00")] });
    expect(pick.main?.currency).toBe("KES");
    expect(pick.now).toBeUndefined();
  });
});

const chargeTypeRevenue = (
  currency: string,
  sourceSystem: string,
  chargeTypeId: number,
  chargeTypeName: string,
  ledgerAccountCode: string,
  count: number,
  amount: string
): ChargeTypeRevenue => ({
  currency,
  sourceSystem,
  chargeTypeId,
  chargeTypeName,
  ledgerAccountCode,
  count,
  amount,
});

describe("finance dashboard: which charge types lead revenue", () => {
  it("ranks fee revenue by charge type in the leading currency, combining source systems", () => {
    const data = {
      revenue: [totals("KES", "900.00")],
      previousRevenue: [],
      byChargeType: [
        chargeTypeRevenue("KES", "POS", 1, "Till fee", "FEE_REVENUE", 2, "100.00"),
        chargeTypeRevenue("KES", "APP", 1, "Till fee", "FEE_REVENUE", 1, "50.00"),
        chargeTypeRevenue("KES", "POS", 2, "Card fee", "FEE_REVENUE", 5, "200.00"),
        chargeTypeRevenue("KES", "POS", 2, "Card fee", "PROVIDER_FEE_EXPENSE", 5, "20.00"),
        chargeTypeRevenue("USD", "POS", 3, "Other currency", "FEE_REVENUE", 9, "999.00"),
      ],
    };

    const rows = topChargeTypes(data, 5);

    expect(rows).toEqual([
      { chargeTypeId: 2, chargeTypeName: "Card fee", count: 5, cents: BigInt(20000) },
      { chargeTypeId: 1, chargeTypeName: "Till fee", count: 3, cents: BigInt(15000) },
    ]);
  });

  it("limits to the given count", () => {
    const data = {
      revenue: [totals("KES", "900.00")],
      previousRevenue: [],
      byChargeType: [
        chargeTypeRevenue("KES", "POS", 1, "A", "FEE_REVENUE", 1, "10.00"),
        chargeTypeRevenue("KES", "POS", 2, "B", "FEE_REVENUE", 1, "20.00"),
        chargeTypeRevenue("KES", "POS", 3, "C", "FEE_REVENUE", 1, "30.00"),
      ],
    };

    expect(topChargeTypes(data, 2)).toHaveLength(2);
  });

  it("is empty when nothing earned", () => {
    expect(topChargeTypes({ revenue: [], previousRevenue: [], byChargeType: [] }, 5)).toEqual([]);
  });
});

describe("finance dashboard: which merchant-balance currency leads", () => {
  it("leads with the currency holding the most money, compared exactly", () => {
    const pick = merchantBalanceCurrencies({
      merchantBalances: {
        ...quietBalances,
        totalByCurrency: [
          { currency: "USD", amount: "999.99" },
          { currency: "KES", amount: "90071992547409931.00" },
        ],
      },
    });
    expect(pick.main?.currency).toBe("KES");
    expect(pick.others).toEqual(["USD"]);
  });

  it("has no leading currency when nothing is held", () => {
    const pick = merchantBalanceCurrencies({ merchantBalances: quietBalances });
    expect(pick.main).toBeNull();
    expect(pick.others).toEqual([]);
  });
});

describe("finance dashboard: which float and clearing currencies lead", () => {
  it("leads float with the currency holding the most money, kept apart from clearing", () => {
    const data = {
      floatPosition: {
        ...quietFloat,
        floatByCurrency: [
          { currency: "USD", amount: "10.00" },
          { currency: "KES", amount: "90000.00" },
        ],
        clearingByCurrency: [{ currency: "UGX", amount: "500.00" }],
      },
    };
    expect(floatCurrencies(data).main?.currency).toBe("KES");
    expect(floatCurrencies(data).others).toEqual(["USD"]);
    expect(clearingCurrencies(data).main?.currency).toBe("UGX");
  });

  it("has no leading currency for either when nothing is held", () => {
    const data = { floatPosition: quietFloat };
    expect(floatCurrencies(data).main).toBeNull();
    expect(clearingCurrencies(data).main).toBeNull();
  });
});

import { describe, expect, it } from "vitest";
import {
  amountChange,
  defaultAccountsQuery,
  defaultBalancesQuery,
  defaultEntriesQuery,
  defaultFindingsQuery,
  defaultHoldsQuery,
  entriesParams,
  findingsParams,
  holdsParams,
  isNegativeAmount,
  isZeroAmount,
  pageParams,
  periodParams,
  periodProblem,
  statementParams,
  sumEntriesByCurrency,
  toCents,
  HOLD_KIND_LABELS,
} from "./model";

describe("report periods (EAT days → the service's UTC instants)", () => {
  it("sends the start of the first EAT day and the start of the day after the last", () => {
    expect(periodParams({ fromDay: "2026-12-01", toDay: "2026-12-07" })).toEqual({
      from: "2026-11-30T21:00:00.000Z",
      to: "2026-12-07T21:00:00.000Z",
    });
  });

  it("allows 366 days and refuses 367, as the service does", () => {
    expect(periodProblem({ fromDay: "2025-12-07", toDay: "2026-12-07" })).toBeNull();
    expect(periodProblem({ fromDay: "2025-12-06", toDay: "2026-12-07" })).toBe(
      "Choose at most 366 days"
    );
  });

  it("refuses a period that ends before it starts or misses a date", () => {
    expect(periodProblem({ fromDay: "2026-12-07", toDay: "2026-12-01" })).toBe(
      "The end date is before the start date"
    );
    expect(periodProblem({ fromDay: "2026-12-07", toDay: "" })).toBe("Choose both dates");
    expect(() => periodParams({ fromDay: "2026-12-07", toDay: "" })).toThrow();
  });

  it("sends a list's date filter as both bounds or neither", () => {
    const query = defaultEntriesQuery();
    expect(entriesParams(query)).not.toHaveProperty("from");
    expect(entriesParams({ ...query, fromDay: "2026-12-07", toDay: "2026-12-07" })).toMatchObject({
      from: "2026-12-06T21:00:00.000Z",
      to: "2026-12-07T21:00:00.000Z",
    });
    expect(() => holdsParams({ ...defaultHoldsQuery(), fromDay: "2026-12-07" })).toThrow();
  });

  it("requires the period on a statement", () => {
    expect(() =>
      statementParams({ accountId: 1, page: 1, pageSize: 25, fromDay: "", toDay: "" })
    ).toThrow();
  });
});

describe("paging", () => {
  it("starts each paged report at 10 rows", () => {
    for (const query of [
      defaultAccountsQuery(),
      defaultBalancesQuery(),
      defaultEntriesQuery(),
      defaultFindingsQuery(),
      defaultHoldsQuery(),
    ]) {
      expect(pageParams(query)).toMatchObject({ page: "0", size: "10" });
    }
  });

  it("turns screen page 1 into the service's page 0", () => {
    expect(pageParams({ page: 1, pageSize: 25 })).toEqual({ page: "0", size: "25" });
    expect(pageParams({ page: 4, pageSize: 10 })).toEqual({ page: "3", size: "10" });
  });

  it("keeps the size within the service's 1–100 and the page at 0 or more", () => {
    expect(pageParams({ page: 0, pageSize: 500 })).toEqual({ page: "0", size: "100" });
    expect(pageParams({ page: -3, pageSize: -1 })).toEqual({ page: "0", size: "1" });
  });

  it("sends only the filters that were chosen", () => {
    expect(findingsParams(defaultFindingsQuery())).toEqual({
      page: "0",
      size: "10",
      status: "OPEN",
    });
    expect(holdsParams({ ...defaultHoldsQuery(), organisationId: " 42 ", currency: "" })).toEqual({
      page: "0",
      size: "10",
      status: "ACTIVE",
      organisationId: "42",
    });
  });
});

describe("exact money", () => {
  it("reads decimal amounts into exact cents, beyond 2^53", () => {
    expect(toCents("12500.00")).toBe(BigInt(1_250_000));
    expect(toCents("-12.5")).toBe(BigInt(-1250));
    expect(toCents("12345678901234567.89")).toBe(BigInt("1234567890123456789"));
    expect(toCents("1e3")).toBeNull();
    expect(toCents(null)).toBeNull();
  });

  it("knows a zero and a negative from the service's two-decimal strings", () => {
    expect(isZeroAmount("0.00")).toBe(true);
    expect(isZeroAmount("-0.00")).toBe(true);
    expect(isZeroAmount("0.01")).toBe(false);
    expect(isZeroAmount(null)).toBe(false);
    expect(isNegativeAmount("-0.01")).toBe(true);
    expect(isNegativeAmount("-0.00")).toBe(false);
  });

  it("compares periods on exact cents", () => {
    expect(amountChange("150.50", "100.00")).toEqual({ direction: "up", text: "+50.5%" });
    expect(amountChange("90.00", "100.00")).toEqual({ direction: "down", text: "−10.0%" });
    expect(amountChange("0.00", "0.00")).toBeNull();
  });

  it("gives no percentage against a previous loss or nothing when the figure can be a loss", () => {
    expect(amountChange("50.00", "-20.00", { positiveBase: true })).toBeNull();
    expect(amountChange("50.00", "0.00", { positiveBase: true })).toBeNull();
    expect(amountChange("50.00", "25.00", { positiveBase: true })).toEqual({
      direction: "up",
      text: "+100.0%",
    });
  });

  it("sums entries' amounts by currency, for one source system only, beyond safe JS integers", () => {
    const rows = [
      { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "90071992547409931.25" },
      { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "0.75" },
      { sourceSystem: "PAYOUT", currency: "KES", totalAmount: "50.00" },
      { sourceSystem: null, currency: "KES", totalAmount: "100.00" },
    ];
    expect(sumEntriesByCurrency(rows, "COLLECTION")).toEqual([
      { currency: "KES", amount: "90071992547409932.00" },
    ]);
    expect(sumEntriesByCurrency(rows, "PAYOUT")).toEqual([{ currency: "KES", amount: "50.00" }]);
  });

  it("keeps currencies separate and preserves signed fractional amounts", () => {
    expect(
      sumEntriesByCurrency(
        [
          { sourceSystem: "PAYOUT", currency: "KES", totalAmount: "-0.10" },
          { sourceSystem: "PAYOUT", currency: "USD", totalAmount: "20.00" },
          { sourceSystem: "PAYOUT", currency: "KES", totalAmount: "-1.20" },
        ],
        "PAYOUT"
      )
    ).toEqual([
      { currency: "KES", amount: "-1.30" },
      { currency: "USD", amount: "20.00" },
    ]);
  });

  it("returns an empty list for no matching postings, never a dropped currency", () => {
    expect(sumEntriesByCurrency([], "COLLECTION")).toEqual([]);
    expect(
      sumEntriesByCurrency(
        [{ sourceSystem: "COLLECTION", currency: "KES", totalAmount: "0.00" }],
        "COLLECTION"
      )
    ).toEqual([{ currency: "KES", amount: "0.00" }]);
  });

  it("returns null instead of silently omitting or rounding an unsupported amount", () => {
    expect(
      sumEntriesByCurrency(
        [
          { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "100.00" },
          { sourceSystem: "COLLECTION", currency: "KES", totalAmount: "0.001" },
        ],
        "COLLECTION"
      )
    ).toBeNull();
  });
});

describe("hold kinds", () => {
  it("merchantRefundHoldsHaveALabel", () => {
    expect(HOLD_KIND_LABELS.MERCHANT_REFUND).toBe("Merchant refund");
  });
});

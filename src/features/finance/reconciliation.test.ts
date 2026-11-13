import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { loadBreaksAction, loadReconciliationAction } from "./reconciliation-actions";
import { breakLinks, reconciliationPeriod } from "./reconciliation";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

// FIN-04: every break links to the records on both sides (spec FIN-04 rules).
describe("both sides of a break", () => {
  it("collections: the payment or the day's payments, and the entry or the clearing statement", () => {
    expect(
      breakLinks({
        check: "collections",
        kind: "NOT_POSTED",
        day: "2026-11-12",
        paybill: { id: 1, shortcode: "400200" },
        payment: { publicId: "0193/a" },
        entry: null,
        clearingAccountId: 3,
      })
    ).toEqual({
      source: { label: "Received payment", href: "/collections/payments/0193%2Fa" },
      ledger: {
        label: "Clearing statement",
        href: "/finance/accounts/3?from=2026-11-12&to=2026-11-12",
      },
    });
    expect(
      breakLinks({
        check: "collections",
        kind: "AMOUNT_DIFFERS",
        day: "2026-11-12",
        paybill: { id: 1, shortcode: "400200" },
        payment: null,
        entry: null,
        clearingAccountId: 3,
      })
    ).toEqual({
      source: {
        label: "Payments that day",
        href: "/collections/payments?paybill=1&from=2026-11-12&to=2026-11-12",
      },
      ledger: {
        label: "Clearing statement",
        href: "/finance/accounts/3?from=2026-11-12&to=2026-11-12",
      },
    });
    expect(
      breakLinks({
        check: "collections",
        kind: "NO_PAYMENT",
        day: "2026-11-12",
        paybill: { id: 1, shortcode: "400200" },
        payment: null,
        entry: { id: 70412 },
        clearingAccountId: 3,
      }).ledger
    ).toEqual({ label: "Ledger entry", href: "/finance/entries/70412" });
  });

  it("suspense, payouts and float: the queue, payout or float page, and the ledger side", () => {
    expect(breakLinks({ check: "suspense", paybillId: 2, suspenseAccountId: 6 })).toEqual({
      source: { label: "Suspense queue", href: "/collections/suspense?paybill=2" },
      ledger: { label: "Suspense statement", href: "/finance/accounts/6" },
    });
    expect(
      breakLinks({
        check: "payout-holds",
        payoutPublicId: "p-1",
        merchantId: 2,
        merchantName: "Baraka",
      })
    ).toEqual({
      source: { label: "Payout", href: "/payouts/list/p-1" },
      ledger: { label: "Merchant's holds", href: "/finance/holds?merchant=2&merchant_name=Baraka" },
    });
    expect(breakLinks({ check: "float", floatAccountId: 12 })).toEqual({
      source: { label: "Float", href: "/payouts/float" },
      ledger: { label: "Float statement", href: "/finance/accounts/12" },
    });
  });
});

// Contract → Reconciliation: by default the last 7 EAT days, today included.
describe("the period checked", () => {
  // 22:30 UTC on the 13th is 01:30 on the 14th in Nairobi.
  const now = new Date("2026-11-13T22:30:00Z");

  it("defaults to the last 7 EAT days, today included", () => {
    expect(reconciliationPeriod(undefined, undefined, now)).toEqual({
      fromDay: "2026-11-08",
      toDay: "2026-11-14",
    });
  });

  it("keeps a valid period from the URL, one day included", () => {
    expect(reconciliationPeriod("2026-10-01", "2026-10-31", now)).toEqual({
      fromDay: "2026-10-01",
      toDay: "2026-10-31",
    });
    expect(reconciliationPeriod("2026-10-05", "2026-10-05", now)).toEqual({
      fromDay: "2026-10-05",
      toDay: "2026-10-05",
    });
  });

  it("falls back to the default for a reversed, malformed or impossible period", () => {
    const fallback = { fromDay: "2026-11-08", toDay: "2026-11-14" };
    expect(reconciliationPeriod("2026-10-31", "2026-10-01", now)).toEqual(fallback);
    expect(reconciliationPeriod("2026-10-01", "yesterday", now)).toEqual(fallback);
    expect(reconciliationPeriod("2026-02-30", "2026-03-02", now)).toEqual(fallback);
    expect(reconciliationPeriod(["2026-10-01"], "2026-10-31", now)).toEqual(fallback);
  });
});

describe("reconciliation actions", () => {
  it("refuse anyone without ledger view, and bad periods, before calling the BFF", async () => {
    signInAs("john.doe"); // an Admin: no area
    expect(
      (await loadReconciliationAction({ fromDay: "2026-11-01", toDay: "2026-11-13" })).success
    ).toBe(false);
    signInAs("peter.omondi");
    expect(
      (await loadReconciliationAction({ fromDay: "2026-11-13", toDay: "2026-11-01" })).success
    ).toBe(false);
    expect(
      (
        await loadBreaksAction({
          check: "refunds" as "float",
          fromDay: "2026-11-01",
          toDay: "2026-11-13",
        })
      ).success
    ).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("give the summary and each check's breaks with money as exact strings", async () => {
    signInAs("peter.omondi");
    const summary = await loadReconciliationAction({ fromDay: "2026-09-01", toDay: "2026-12-31" });
    expect(summary.success).toBe(true);
    expect(summary.data!.checks.map((row) => row.check)).toEqual([
      "collections",
      "suspense",
      "payout-holds",
      "float",
    ]);
    const float = await loadBreaksAction({
      check: "float",
      fromDay: "2026-09-01",
      toDay: "2026-12-31",
    });
    expect(float.success).toBe(true);
    expect(
      float.data!.items.every(
        (row) => row.check === "float" && /^-?\d+(\.\d{1,2})?$/.test(row.difference ?? "0")
      )
    ).toBe(true);
  });
});

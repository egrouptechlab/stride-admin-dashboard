import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeDashboard = vi.hoisted(() => vi.fn());
vi.mock("./service/api", () => ({ payoutLookupApi: async () => ({ dashboard: fakeDashboard }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { eatToday } from "@/lib/time";
import { loadPayoutDashboardAction } from "./dashboard-actions";
import type { PayoutsDashboard } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** The last 30 EAT days, today included. */
function last30Days() {
  const today = eatToday();
  const first = new Date(Date.parse(`${today}T00:00:00.000Z`) - 29 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  return { fromDay: first, toDay: today };
}

const money = (amount: string) => ({ currency: "KES", count: 1, amount });

/** A payout-service dashboard, already mapped, with 30 buckets each side. */
function aDashboard(): PayoutsDashboard {
  const bucket = () => ({
    start: "2026-11-01T00:00:00.000Z",
    paid: [money("100")],
    successRateBps: 9000,
  });
  const previousBucket = () => ({ start: "2026-10-01T00:00:00.000Z", paid: [money("90")] });
  return {
    source: "payout-service",
    paidOut: [{ ...money("1000"), feeAmount: "10" }],
    successRate: { success: 9, ended: 10, rateBps: 9000 },
    completionSeconds: { count: 10, p50: 30, p95: 90 },
    payouts: { total: 10, byStatus: { COMPLETED: 9, FAILED: 1 } },
    providerSuccess: [
      {
        provider: { id: 1, code: "SAF_KE", name: "Safaricom" },
        success: 9,
        failed: 1,
        returned: 0,
        unknown: 0,
        successRateBps: 9000,
      },
    ],
    failureCodes: [{ failureCode: "INSUFFICIENT_FUNDS", count: 1 }],
    topMerchants: [{ ...money("1000"), merchantId: 1, merchantName: "Buysimu" }],
    series: { unit: "day", buckets: Array.from({ length: 30 }, bucket) },
    previous: {
      paidOut: [{ ...money("900"), feeAmount: "9" }],
      successRate: { success: 8, ended: 9, rateBps: 8888 },
      completionSeconds: { count: 9, p50: 28, p95: 88 },
      from: "2026-10-01T00:00:00.000Z",
      to: "2026-10-30T00:00:00.000Z",
      series: { buckets: Array.from({ length: 30 }, previousBucket) },
    },
  };
}

beforeEach(() => {
  resetMockStore();
  fakeDashboard.mockReset().mockResolvedValue({ ok: true, data: aDashboard() });
});

describe("payouts dashboard action (PAY-11)", () => {
  it("refuses without psp.payout.view, and days in the wrong form or order", async () => {
    signInAs("john.doe");
    expect(await loadPayoutDashboardAction(last30Days())).toMatchObject({
      success: false,
      data: null,
    });
    signInAs("mercy.wambui");
    expect(
      (await loadPayoutDashboardAction({ fromDay: "1/11/2026", toDay: "2026-11-12" })).success
    ).toBe(false);
    expect(
      (await loadPayoutDashboardAction({ fromDay: "2026-11-12", toDay: "2026-11-01" })).success
    ).toBe(false);
  });

  it("lets collections and finance read it, as they read the payouts list", async () => {
    for (const username of ["faith.njeri", "peter.omondi"]) {
      signInAs(username);
      expect((await loadPayoutDashboardAction(last30Days())).success, username).toBe(true);
    }
  });

  it("returns the BFF's figures with money as exact strings and rates in basis points", async () => {
    signInAs("mercy.wambui");
    const reply = await loadPayoutDashboardAction(last30Days());
    expect(reply.success).toBe(true);
    const data = reply.data!;
    expect(data.payouts.total).toBeGreaterThan(0);
    expect(
      data.paidOut.every((row) => /^\d+$/.test(row.amount) && /^\d+$/.test(row.feeAmount))
    ).toBe(true);
    expect(
      data.providerSuccess.every(
        (row) => row.successRateBps === null || Number.isInteger(row.successRateBps)
      )
    ).toBe(true);
    expect(data.successRate.ended).toBeGreaterThanOrEqual(data.successRate.success);
    expect(data.series.unit).toBe("day");
    expect(data.series.buckets).toHaveLength(30);
    expect(
      data.series.buckets.every((bucket) => bucket.paid.every((item) => /^\d+$/.test(item.amount)))
    ).toBe(true);
    expect(data.topMerchants[0]).toMatchObject({ merchantName: expect.any(String) });
    expect(data.series.buckets.every((bucket) => "successRateBps" in bucket)).toBe(true);
    expect(data.previous.series.buckets).toHaveLength(30);
    expect(data.previous.paidOut.every((row) => /^\d+$/.test(row.amount))).toBe(true);
    expect(data.failureCodes[0]).toMatchObject({ failureCode: expect.any(String) });
  });
});

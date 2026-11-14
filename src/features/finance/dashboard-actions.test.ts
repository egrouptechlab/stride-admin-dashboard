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
import { ApiClient } from "@/lib/api/client";
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { eatToday } from "@/lib/time";
import { createFinanceDashboardApi } from "./dashboard-api";
import { loadFinanceDashboardAction } from "./dashboard-actions";

// FIN-09 (contract → Finance dashboard): psp.ledger.view first (no BFF call), the period checked
// before calling, and money kept as the BFF's exact whole-unit strings.

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * 86_400_000).toISOString().slice(0, 10);
const today = () => ({ fromDay: eatToday(), toDay: eatToday() });

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("finance dashboard action (FIN-09)", () => {
  it("refuses anyone without psp.ledger.view before calling the BFF", async () => {
    signInAs("john.doe");
    expect(await loadFinanceDashboardAction(today())).toMatchObject({
      success: false,
      data: null,
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("refuses days in the wrong form or order, or more than 366 days, before calling the BFF", async () => {
    signInAs("peter.omondi");
    const day = eatToday();
    for (const period of [
      { fromDay: "1/11/2026", toDay: day },
      { fromDay: day, toDay: shift(day, -1) },
      { fromDay: shift(day, -366), toDay: day },
      undefined,
    ]) {
      const reply = await loadFinanceDashboardAction(period as never);
      expect(reply).toMatchObject({ success: false, data: null });
    }
    expect(sessionApi.calls).toBe(0);
  });

  it("loads the period for ledger viewers, read-only teams included", async () => {
    for (const username of ["peter.omondi", "samuel.kariuki"]) {
      signInAs(username);
      const reply = await loadFinanceDashboardAction({
        fromDay: shift(eatToday(), -29),
        toDay: eatToday(),
      });
      expect(reply.success).toBe(true);
      expect(reply.data?.series.unit).toBe("day");
      expect(reply.data?.series.buckets).toHaveLength(30);
      expect(reply.data?.previous.series.buckets).toHaveLength(30);
      for (const revenue of reply.data!.revenue) expect(revenue.netRevenue).toMatch(/^-?\d+$/);
    }
  });
});

describe("finance dashboard reply", () => {
  const client = (data: unknown) =>
    new ApiClient({
      request: async (_request, schema) =>
        schema.parse({ success: true, resultCode: 200, message: "OK", data }),
    });
  const reply = (fees: string) => ({
    checked_at: "2026-11-14T09:00:00Z",
    revenue: [
      {
        currency: "KES",
        collection_fees: fees,
        payout_fees: "0",
        fees,
        provider_charges: "0",
        net_revenue: fees,
        matches_ledger: true,
      },
    ],
    series: { unit: "hour", buckets: [] },
    previous: {
      from: "2026-11-12T21:00:00Z",
      to: "2026-11-13T21:00:00Z",
      revenue: [],
      series: { buckets: [] },
    },
    reconciliation: { breaks: 0, checks: [] },
    adjustments: { waiting: 0, oldest_prepared_at: null },
    expired_holds: { count: 0, held: [], oldest_expired_at: null },
    in_transit: [],
  });

  it("keeps money as the exact whole-unit strings, beyond 2^53", async () => {
    const data = await createFinanceDashboardApi(
      client(reply("90071992547409930")),
      "token"
    ).dashboard("2026-11-14", "2026-11-14");
    expect(data.revenue[0].fees).toBe("90071992547409930");
  });

  it("refuses an amount with cents or as a number", async () => {
    const api = (fees: unknown) => createFinanceDashboardApi(client(reply(fees as string)), "t");
    await expect(api("12.50").dashboard("2026-11-14", "2026-11-14")).rejects.toThrow();
    await expect(api(1250).dashboard("2026-11-14", "2026-11-14")).rejects.toThrow();
  });
});

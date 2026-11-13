import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { loadDashboardAction } from "./dashboard-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

beforeEach(() => resetMockStore());

describe("collections dashboard action (COL-08)", () => {
  it("refuses without psp.collection.view, and days in the wrong form or order", async () => {
    signInAs("john.doe"); // an Admin: no collections access
    expect(await loadDashboardAction({ fromDay: "2026-11-01", toDay: "2026-11-12" })).toMatchObject(
      { success: false }
    );
    signInAs("faith.njeri");
    expect((await loadDashboardAction({ fromDay: "1/11/2026", toDay: "2026-11-12" })).success).toBe(
      false
    );
    expect(
      (await loadDashboardAction({ fromDay: "2026-11-12", toDay: "2026-11-01" })).success
    ).toBe(false);
  });

  it("returns the BFF's figures for EAT days, money as strings and rates in basis points", async () => {
    signInAs("faith.njeri");
    const reply = await loadDashboardAction({ fromDay: "2026-11-01", toDay: "2026-11-30" });
    expect(reply.success).toBe(true);
    expect(reply.data?.requests.total).toBeGreaterThan(0);
    expect(reply.data?.received.every((item) => /^\d+$/.test(item.amount))).toBe(true);
    expect(
      reply.data?.pushSuccess.find((item) => item.paybill.shortcode === "400200")?.successRateBps
    ).toBe(5000);
    expect(reply.data?.outbox).toEqual({ PENDING: 2, FAILED: 1 });
    // Analytics fields, mapped for the charts with money still as strings.
    expect(reply.data?.series.unit).toBe("day");
    expect(reply.data?.series.buckets).toHaveLength(30);
    expect(
      reply.data?.series.buckets.every((bucket) =>
        bucket.received.every((item) => /^\d+$/.test(item.amount))
      )
    ).toBe(true);
    const data = reply.data!;
    expect(
      data.collected.every((row) => /^\d+$/.test(row.amount) && /^\d+$/.test(row.feeAmount))
    ).toBe(true);
    expect(data.pushRate.ended).toBeGreaterThanOrEqual(data.pushRate.success);
    expect(data.autoMatched.received).toBeGreaterThanOrEqual(data.autoMatched.matched);
    expect(data.timeToPaySeconds.count).toBeGreaterThan(0);
    expect(data.topMerchants[0]).toMatchObject({ merchantName: expect.any(String) });
    expect(data.series.buckets.every((bucket) => "pushRateBps" in bucket)).toBe(true);
    expect(data.previous.series.buckets).toHaveLength(30);
    expect(data.previous.collected.every((row) => /^\d+$/.test(row.amount))).toBe(true);
  });
});

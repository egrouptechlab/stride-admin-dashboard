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
    signInAs("mercy.wambui");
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
  });
});

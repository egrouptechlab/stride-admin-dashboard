import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const PERIOD = {
  from: "2026-11-01T00:00:00.000Z",
  to: new Date(Date.now() + 3_600_000).toISOString(),
};

function get(path: ApiRouteTemplate, query: Record<string, string> = {}, as = "faith.njeri") {
  return handleMockRequest({
    method: "GET",
    path,
    routeTemplate: path,
    query,
    correlationId: "dashboard-test",
    token: issueMockToken(idOf(as)),
  });
}
type Dashboard = {
  requests: { total: number; by_status: Record<string, number> };
  push_success: {
    provider_name: string;
    paybill: { id: number; shortcode: string };
    success: number;
    failed: number;
    timed_out: number;
    cancelled_by_user: number;
    success_rate_bps: number | null;
  }[];
  received: {
    paybill: { id: number; shortcode: string };
    currency: string;
    count: number;
    amount: string;
  }[];
  suspense: { open: number; in_review: number; past_sla: number };
  unposted: { count: number; oldest: { provider_transaction_id: string; received_at: string }[] };
  webhooks: {
    failed: number;
    dead: number;
    by_merchant: { merchant_id: number; merchant_name: string; failed: number; dead: number }[];
  };
  outbox: Record<string, number>;
};
const dashboard = async (query = PERIOD) =>
  (await get("/collections/dashboard", query)).data as Dashboard;
const totalOf = async (path: ApiRouteTemplate, query: Record<string, string>) =>
  ((await get(path, query)).data as { totalItems: number }).totalItems;

beforeEach(() => resetMockStore());

describe("GET /collections/dashboard (COL-08): every figure matches its list", () => {
  it("counts requests by status in the period, as the requests list does", async () => {
    const data = await dashboard();
    expect(data.requests.total).toBe(
      Object.values(data.requests.by_status).reduce((a, b) => a + b, 0)
    );
    for (const [status, count] of Object.entries(data.requests.by_status))
      expect(await totalOf("/collections/requests", { ...PERIOD, status })).toBe(count);
  });

  it("gives each provider and paybill's push success rate in basis points", async () => {
    const row = (await dashboard()).push_success.find(
      (item) => item.paybill.shortcode === "400200"
    )!;
    expect(row).toMatchObject({
      provider_name: "Safaricom M-Pesa",
      success: 1,
      timed_out: 1,
      success_rate_bps: 5000,
    });
  });

  it("sums received money per paybill and currency, as whole units, matching the payments list count", async () => {
    const data = await dashboard();
    for (const item of data.received) {
      expect(item.amount).toMatch(/^\d+$/);
      expect(
        await totalOf("/collections/payments", {
          ...PERIOD,
          collection_account_id: String(item.paybill.id),
        })
      ).toBe(item.count);
    }
  });

  it("shows the suspense queue, unposted payments and failing webhooks as their lists do now", async () => {
    const data = await dashboard();
    expect(await totalOf("/collections/suspense-cases", { status: "OPEN" })).toBe(
      data.suspense.open
    );
    expect(await totalOf("/collections/suspense-cases", { status: "IN_REVIEW" })).toBe(
      data.suspense.in_review
    );
    expect(await totalOf("/collections/suspense-cases", { overdue: "true" })).toBe(
      data.suspense.past_sla
    );
    expect(await totalOf("/collections/payments", { posted: "false" })).toBe(data.unposted.count);
    expect(await totalOf("/collections/webhooks", { status: "DEAD" })).toBe(data.webhooks.dead);
    for (const merchant of data.webhooks.by_merchant)
      expect(
        await totalOf("/collections/webhooks", {
          status: "FAILED",
          merchant_id: String(merchant.merchant_id),
        })
      ).toBe(merchant.failed);
  });

  it("lists the oldest unposted payments first and counts the outbox still pending or failed", async () => {
    const data = await dashboard();
    const times = data.unposted.oldest.map((row) => Date.parse(row.received_at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(data.outbox).toEqual({ PENDING: 2, FAILED: 1 });
  });

  it("narrows period figures to the period", async () => {
    const empty = await dashboard({
      from: "2020-01-01T00:00:00.000Z",
      to: "2020-01-02T00:00:00.000Z",
    });
    expect(empty.requests.total).toBe(0);
    expect(empty.received).toEqual([]);
    expect(empty.push_success).toEqual([]);
  });

  it("needs psp.collection.view and a valid period", async () => {
    expect((await get("/collections/dashboard", PERIOD, "mercy.wambui")).resultCode).toBe(403);
    expect(
      (await get("/collections/dashboard", { from: "yesterday", to: PERIOD.to })).resultCode
    ).toBe(422);
  });
});

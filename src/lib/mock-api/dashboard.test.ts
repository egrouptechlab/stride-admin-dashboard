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

type Analytics = Dashboard & {
  series: {
    unit: "hour" | "day" | "week";
    buckets: {
      start: string;
      requests: number;
      paid: number;
      failed: number;
      received: { currency: string; count: number; amount: string }[];
    }[];
  };
  received_by_source: { source: string; currency: string; count: number; amount: string }[];
  received_by_provider: {
    provider_name: string;
    currency: string;
    count: number;
    amount: string;
  }[];
};
const analytics = async (query: Record<string, string>) =>
  (await get("/collections/dashboard", query)).data as Analytics;
/** Money per currency, summed from rows of `{ currency, amount }`. */
const sums = (rows: { currency: string; amount: string }[]) => {
  const out: Record<string, bigint> = {};
  for (const row of rows) out[row.currency] = (out[row.currency] ?? BigInt(0)) + BigInt(row.amount);
  return out;
};

describe("GET /collections/dashboard analytics fields (contract → Analytics fields)", () => {
  it("uses hourly buckets for one EAT day, every hour present, oldest first", async () => {
    // 12 Nov 2026 in EAT: 11 Nov 21:00 UTC to 12 Nov 21:00 UTC.
    const data = await analytics({
      from: "2026-11-11T21:00:00.000Z",
      to: "2026-11-12T21:00:00.000Z",
    });
    expect(data.series.unit).toBe("hour");
    expect(data.series.buckets).toHaveLength(24);
    expect(data.series.buckets[0].start).toBe("2026-11-11T21:00:00.000Z");
    expect(data.series.buckets[23].start).toBe("2026-11-12T20:00:00.000Z");
  });

  it("uses daily buckets up to 92 days and weekly ones (from Monday, EAT) beyond", async () => {
    const week = await analytics({
      from: "2026-11-05T21:00:00.000Z",
      to: "2026-11-12T21:00:00.000Z",
    });
    expect(week.series.unit).toBe("day");
    expect(week.series.buckets.map((bucket) => bucket.start)).toHaveLength(7);
    expect(week.series.buckets[1].start).toBe("2026-11-06T21:00:00.000Z");

    const long = await analytics({
      from: "2026-06-30T21:00:00.000Z",
      to: "2026-11-12T21:00:00.000Z",
    });
    expect(long.series.unit).toBe("week");
    // Monday 29 Jun 2026 00:00 EAT is Sunday 28 Jun 21:00 UTC; each bucket a week later.
    expect(long.series.buckets[0].start).toBe("2026-06-28T21:00:00.000Z");
    expect(
      Date.parse(long.series.buckets[1].start) - Date.parse(long.series.buckets[0].start)
    ).toBe(7 * 86_400_000);
  });

  it("adds up to the period's figures: requests, paid, failed and money received", async () => {
    const data = await analytics(PERIOD);
    const buckets = data.series.buckets;
    const total = (pick: (bucket: (typeof buckets)[number]) => number) =>
      buckets.reduce((sum, bucket) => sum + pick(bucket), 0);
    const status = data.requests.by_status;
    expect(total((bucket) => bucket.requests)).toBe(data.requests.total);
    expect(total((bucket) => bucket.paid)).toBe(status.SUCCESS ?? 0);
    expect(total((bucket) => bucket.failed)).toBe(
      (status.FAILED ?? 0) + (status.EXPIRED ?? 0) + (status.CANCELLED ?? 0)
    );
    expect(sums(buckets.flatMap((bucket) => bucket.received))).toEqual(sums(data.received));
    expect(total((bucket) => bucket.received.reduce((sum, item) => sum + item.count, 0))).toBe(
      data.received.reduce((sum, item) => sum + item.count, 0)
    );
  });

  it("splits money received by source and by provider, each adding up to the total", async () => {
    const data = await analytics(PERIOD);
    expect(data.received_by_source.length).toBeGreaterThan(0);
    expect(data.received_by_source.every((row) => ["PUSH", "C2B"].includes(row.source))).toBe(true);
    expect(sums(data.received_by_source)).toEqual(sums(data.received));
    expect(sums(data.received_by_provider)).toEqual(sums(data.received));
    expect(data.received_by_provider.every((row) => row.provider_name.length > 0)).toBe(true);
  });
});

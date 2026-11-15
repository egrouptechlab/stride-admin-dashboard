import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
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
    expect((await get("/collections/dashboard", PERIOD, "john.doe")).resultCode).toBe(403);
    expect(
      (await get("/collections/dashboard", { from: "yesterday", to: PERIOD.to })).resultCode
    ).toBe(422);
  });
});

type Money = { currency: string; count: number; amount: string };
type Rate = { success: number; ended: number; rate_bps: number | null };
type Figures = {
  collected: (Money & { fee_amount: string })[];
  auto_matched: { matched: number; received: number; rate_bps: number | null };
  push_rate: Rate;
  time_to_pay_seconds: { count: number; p50: number | null; p95: number | null };
};
type Analytics = Dashboard &
  Figures & {
    top_merchants: (Money & { merchant_id: number; merchant_name: string })[];
    series: {
      unit: "hour" | "day" | "week";
      buckets: { start: string; received: Money[]; push_rate_bps: number | null }[];
    };
    previous: Figures & {
      from: string;
      to: string;
      series: { buckets: { start: string; received: Money[] }[] };
    };
  };
const analytics = async (query: Record<string, string>) =>
  (await get("/collections/dashboard", query)).data as Analytics;
/** Money per currency, summed from rows of `{ currency, amount }`. */
const sums = (rows: { currency: string; amount: string }[]) => {
  const out: Record<string, bigint> = {};
  for (const row of rows) out[row.currency] = (out[row.currency] ?? BigInt(0)) + BigInt(row.amount);
  return out;
};
const total = (values: string[]) => values.reduce((sum, value) => sum + BigInt(value), BigInt(0));
const DAY = 86_400_000;
const EAT = 3 * 3_600_000;
/** The last 30 EAT days, today included, as the dashboard sends them. */
const todayEnd = Math.floor((Date.now() + EAT) / DAY) * DAY - EAT + DAY;
const LAST_30 = {
  from: new Date(todayEnd - 30 * DAY).toISOString(),
  to: new Date(todayEnd).toISOString(),
};
const inRange = (at: string, range: { from: string; to: string }) =>
  Date.parse(at) >= Date.parse(range.from) && Date.parse(at) < Date.parse(range.to);
const nearestRank = (sorted: number[], percent: number) =>
  sorted.length ? sorted[Math.ceil((percent / 100) * sorted.length) - 1] : null;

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

  it("sums the money collected per currency, with its fees, as the payments list shows it", async () => {
    const data = await analytics(LAST_30);
    expect(data.collected.length).toBeGreaterThan(0);
    for (const row of data.collected) {
      const page = (
        await get("/collections/payments", { ...LAST_30, currency: row.currency, pageSize: "100" })
      ).data as { items: { amount: string; fee_amount: string }[]; totalItems: number };
      expect(row.count).toBe(page.totalItems);
      expect(row.count).toBeLessThanOrEqual(100);
      expect(BigInt(row.amount)).toBe(total(page.items.map((item) => item.amount)));
      expect(BigInt(row.fee_amount)).toBe(total(page.items.map((item) => item.fee_amount)));
    }
    expect(sums(data.collected)).toEqual(sums(data.received));
    expect(await totalOf("/collections/payments", { ...LAST_30, currency: "UGX" })).toBe(0);
  });

  it("rates automatic matching: received payments that never went to suspense", async () => {
    const data = await analytics(PERIOD);
    const store = getMockStore();
    const received = store.received_payment.filter((row) => inRange(row.received_at, PERIOD));
    const suspended = new Set(store.suspense_case.map((row) => row.received_payment_id));
    const matched = received.filter((row) => !suspended.has(row.id)).length;
    expect(matched).toBeLessThan(received.length);
    expect(data.auto_matched).toEqual({
      matched,
      received: received.length,
      rate_bps: Math.round((matched * 10000) / received.length),
    });
  });

  it("rates every push in the period as the paybill rows do, together", async () => {
    const data = await analytics(LAST_30);
    const success = data.push_success.reduce((sum, row) => sum + row.success, 0);
    const ended = data.push_success.reduce(
      (sum, row) => sum + row.success + row.failed + row.timed_out + row.cancelled_by_user,
      0
    );
    expect(data.push_rate).toEqual({
      success,
      ended,
      rate_bps: Math.round((success * 10000) / ended),
    });
  });

  it("gives time to pay as nearest-rank p50 and p95 of push sent → payment received", async () => {
    const data = await analytics(LAST_30);
    const store = getMockStore();
    const seconds = store.received_payment
      .filter((row) => row.push_attempt_id !== null && inRange(row.received_at, LAST_30))
      .map((row) => {
        const push = store.push_attempt.find((attempt) => attempt.id === row.push_attempt_id)!;
        return Math.round((Date.parse(row.received_at) - Date.parse(push.sent_at!)) / 1000);
      })
      .sort((a, b) => a - b);
    expect(seconds.length).toBeGreaterThan(20);
    expect(data.time_to_pay_seconds).toEqual({
      count: seconds.length,
      p50: nearestRank(seconds, 50),
      p95: nearestRank(seconds, 95),
    });
  });

  it("ranks the top five merchants by money collected, each matching its payments list", async () => {
    const data = await analytics(LAST_30);
    expect(data.top_merchants.length).toBeGreaterThan(1);
    for (const currency of new Set(data.top_merchants.map((row) => row.currency))) {
      const rows = data.top_merchants.filter((row) => row.currency === currency);
      expect(rows.length).toBeLessThanOrEqual(5);
      const amounts = rows.map((row) => BigInt(row.amount));
      expect(amounts).toEqual([...amounts].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
    }
    for (const row of data.top_merchants)
      expect(
        await totalOf("/collections/payments", {
          ...LAST_30,
          merchant_id: String(row.merchant_id),
          currency: row.currency,
        })
      ).toBe(row.count);
  });

  it("charts money received and the push rate per bucket, adding up to the period", async () => {
    const data = await analytics(LAST_30);
    const buckets = data.series.buckets;
    expect(buckets).toHaveLength(30);
    expect(sums(buckets.flatMap((bucket) => bucket.received))).toEqual(sums(data.collected));
    const busy = buckets.filter((bucket) => bucket.push_rate_bps !== null);
    expect(busy.length).toBeGreaterThan(10);
    for (const bucket of busy.slice(0, 3)) {
      const day = {
        from: bucket.start,
        to: new Date(Date.parse(bucket.start) + DAY).toISOString(),
      };
      expect(bucket.push_rate_bps).toBe((await analytics(day)).push_rate.rate_bps);
    }
  });

  it("gives the previous period of equal length, with figures as if asked for it directly", async () => {
    // A closed period (ending yesterday): compared with the whole previous one. While a period
    // runs, the previous one is cut to the same elapsed time (dashboard-previous.test.ts).
    const closed = {
      from: new Date(Date.parse(LAST_30.from) - DAY).toISOString(),
      to: new Date(Date.parse(LAST_30.to) - DAY).toISOString(),
    };
    const data = await analytics(closed);
    const { previous } = data;
    expect(previous.to).toBe(closed.from);
    expect(Date.parse(previous.to) - Date.parse(previous.from)).toBe(30 * DAY);
    const asked = await analytics({ from: previous.from, to: previous.to });
    for (const key of ["collected", "auto_matched", "push_rate", "time_to_pay_seconds"] as const)
      expect(previous[key], key).toEqual(asked[key]);
    expect(previous.collected.length).toBeGreaterThan(0);
    expect(previous.series.buckets).toHaveLength(data.series.buckets.length);
    expect(previous.series.buckets.map((bucket) => bucket.received)).toEqual(
      asked.series.buckets.map((bucket) => bucket.received)
    );
  });

  it("no longer sends the source and provider splits (revised 2026-11-13)", async () => {
    const data = (await analytics(PERIOD)) as unknown as Record<string, unknown>;
    expect(data.received_by_source).toBeUndefined();
    expect(data.received_by_provider).toBeUndefined();
  });
});

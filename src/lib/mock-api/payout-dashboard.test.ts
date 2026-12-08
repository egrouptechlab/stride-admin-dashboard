import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eatDayToUtcRange, eatToday } from "../time";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { lastAttempt } from "./routes/payout-helpers";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// `GET /payouts/dashboard` (contract → Payouts dashboard, PAY-11): every count equals the payouts
// with the same filters; rates, percentiles and buckets follow the contract's rules.

const OPERATOR = "mercy.wambui";
// An Admin: staff and roles only, no area.
const ADMIN = "john.doe";
const DAY = 86_400_000;
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

/** Covers the fixed-date seed rows and the dated history before them. */
const PERIOD = {
  from: new Date(
    Math.min(Date.now() - 31 * DAY, Date.parse("2026-11-01T00:00:00.000Z"))
  ).toISOString(),
  to: new Date(Date.now() + 3_600_000).toISOString(),
};

function get(path: string, routeTemplate: ApiRouteTemplate, query: Record<string, string> = {}) {
  return handleMockRequest({
    method: "GET",
    path,
    routeTemplate,
    query,
    correlationId: "payout-dashboard-test",
    token: issueMockToken(idOf(OPERATOR)),
  });
}

type Money = { currency: string; count: number; amount: string };
type Dashboard = {
  payouts: {
    total: number;
    by_status: Record<string, number>;
    by_rail: { rail: string; count: number }[];
  };
  provider_success: {
    provider: { id: number; code: string; name: string };
    success: number;
    failed: number;
    returned: number;
    unknown: number;
    success_rate_bps: number | null;
  }[];
  paid_out: (Money & { fee_amount: string })[];
  success_rate: { success: number; ended: number; rate_bps: number | null };
  completion_seconds: { count: number; p50: number | null; p95: number | null };
  series: {
    unit: "hour" | "day" | "week";
    buckets: { start: string; paid: Money[]; success_rate_bps: number | null }[];
  };
  top_merchants: (Money & { merchant_id: number; merchant_name: string })[];
  failure_codes: { failure_code: string; count: number }[];
  previous: Pick<Dashboard, "paid_out" | "success_rate" | "completion_seconds"> & {
    from: string;
    to: string;
    series: { buckets: { start: string; paid: Money[] }[] };
  };
};
type Row = Record<string, unknown>;

const dashboard = async (query: Record<string, string> = PERIOD) =>
  (await get("/payouts/dashboard", "/payouts/dashboard", query)).data as Dashboard;
/** The period's payouts as the payouts list filters them, read straight from the store. */
const payouts = async (query: Record<string, string>) => {
  const store = getMockStore();
  const from = Date.parse(PERIOD.from);
  const to = Date.parse(PERIOD.to);
  const items = store.payout.filter((row) => {
    const at = Date.parse(row.created_at);
    const attempt = lastAttempt(store, row.id);
    return (
      at >= from &&
      at < to &&
      (!query.status || row.status === query.status) &&
      (!query.currency || row.currency === query.currency) &&
      (!query.merchant_id || String(row.organisation_id) === query.merchant_id) &&
      (!query.failure_code || row.failure_code === query.failure_code) &&
      (!query.rail || attempt?.rail === query.rail) &&
      (!query.provider_id || String(attempt?.payment_provider_id) === query.provider_id)
    );
  });
  return { items: items as unknown as Row[], totalItems: items.length };
};
const countOf = async (query: Record<string, string>) => (await payouts(query)).totalItems;
const sum = (values: string[]) =>
  String(values.reduce((total, value) => total + BigInt(value), BigInt(0)));
const rate = (success: number, ended: number) =>
  ended ? Math.round((success * 10000) / ended) : null;

beforeEach(() => resetMockStore());

describe("GET /payouts/dashboard: access and period", () => {
  it("needs psp.payout.view", async () => {
    const reply = await handleMockRequest({
      method: "GET",
      path: "/payouts/dashboard",
      routeTemplate: "/payouts/dashboard",
      query: PERIOD,
      correlationId: "payout-dashboard-test",
      token: issueMockToken(idOf(ADMIN)),
    });
    expect(reply.resultCode).toBe(403);
  });

  it("refuses a missing, malformed or backwards period", async () => {
    for (const query of [
      {} as Record<string, string>,
      { from: "yesterday", to: PERIOD.to },
      { from: PERIOD.to, to: PERIOD.from },
    ])
      expect((await get("/payouts/dashboard", "/payouts/dashboard", query)).resultCode).toBe(422);
  });
});

describe("GET /payouts/dashboard: period figures match the payouts they count (PAY-01)", () => {
  it("counts payouts created in the period by status and by rail", async () => {
    const data = await dashboard();
    expect(data.payouts.total).toBe(await countOf({}));
    expect(Object.keys(data.payouts.by_status).length).toBeGreaterThan(3);
    for (const [status, count] of Object.entries(data.payouts.by_status))
      expect(count, status).toBe(await countOf({ status }));
    expect(data.payouts.by_rail.length).toBeGreaterThan(1);
    for (const row of data.payouts.by_rail)
      expect(row.count, row.rail).toBe(await countOf({ rail: row.rail }));
  });

  it("rates each provider: SUCCESS against SUCCESS + FAILED + RETURNED, UNKNOWN left out", async () => {
    const data = await dashboard();
    expect(data.provider_success.length).toBeGreaterThan(1);
    for (const row of data.provider_success) {
      const provider_id = String(row.provider.id);
      expect(row.success).toBe(await countOf({ provider_id, status: "SUCCESS" }));
      expect(row.failed).toBe(await countOf({ provider_id, status: "FAILED" }));
      expect(row.returned).toBe(await countOf({ provider_id, status: "RETURNED" }));
      expect(row.unknown).toBe(await countOf({ provider_id, status: "UNKNOWN" }));
      expect(row.success_rate_bps).toBe(rate(row.success, row.success + row.failed + row.returned));
    }
    expect(data.provider_success.some((row) => row.unknown > 0)).toBe(true);
  });

  it("sums money paid out per currency from SUCCESS payouts, exactly, as strings", async () => {
    const data = await dashboard();
    expect(data.paid_out.length).toBeGreaterThan(0);
    for (const row of data.paid_out) {
      const page = await payouts({ status: "SUCCESS", currency: row.currency });
      expect(row.count).toBe(page.totalItems);
      expect(row.amount).toBe(sum(page.items.map((item) => String(item.amount))));
      expect(row.fee_amount).toBe(sum(page.items.map((item) => String(item.fee_amount))));
      expect(row.amount).toMatch(/^\d+$/);
    }
  });

  it("ranks the top five merchants by money paid out, each matching its payouts list", async () => {
    const data = await dashboard();
    expect(data.top_merchants.length).toBeGreaterThan(1);
    for (const currency of new Set(data.top_merchants.map((row) => row.currency))) {
      const rows = data.top_merchants.filter((row) => row.currency === currency);
      expect(rows.length).toBeLessThanOrEqual(5);
      const amounts = rows.map((row) => BigInt(row.amount));
      expect(amounts).toEqual([...amounts].sort((x, y) => (x < y ? 1 : x > y ? -1 : 0)));
    }
    for (const row of data.top_merchants) {
      const page = await payouts({
        status: "SUCCESS",
        merchant_id: String(row.merchant_id),
        currency: row.currency,
      });
      expect(row.count, row.merchant_name).toBe(page.totalItems);
      expect(row.amount).toBe(sum(page.items.map((item) => String(item.amount))));
    }
  });

  it("sends no queue counts: their pages are gone and payout-service has no such queues", async () => {
    const data = (await dashboard()) as unknown as Record<string, unknown>;
    for (const key of ["approvals", "attention", "screening", "float", "webhooks"])
      expect(data, key).not.toHaveProperty(key);
  });

  it("no longer sends the destination-type split (revised 2026-11-13)", async () => {
    expect((await dashboard()) as unknown as Record<string, unknown>).not.toHaveProperty(
      "paid_by_destination_type"
    );
  });

  it("rates the period overall and leaves CANCELLED out of the ended payouts", async () => {
    const data = await dashboard();
    const by = data.payouts.by_status;
    const ended = (by.SUCCESS ?? 0) + (by.FAILED ?? 0) + (by.RETURNED ?? 0);
    expect(by.CANCELLED).toBeGreaterThan(0);
    expect(data.success_rate).toEqual({
      success: by.SUCCESS,
      ended,
      rate_bps: rate(by.SUCCESS, ended),
    });
  });

  it("ranks failure codes of FAILED and RETURNED payouts, most first, up to five", async () => {
    const data = await dashboard();
    expect(data.failure_codes.length).toBeGreaterThan(1);
    expect(data.failure_codes.length).toBeLessThanOrEqual(5);
    const counts = data.failure_codes.map((row) => row.count);
    expect(counts).toEqual([...counts].sort((a, b) => b - a));
    for (const row of data.failure_codes)
      expect(row.count, row.failure_code).toBe(await countOf({ failure_code: row.failure_code }));
  });

  it("gives completion time as nearest-rank p50 and p95 of submitted → completed", async () => {
    const data = await dashboard();
    const from = Date.parse(PERIOD.from);
    const to = Date.parse(PERIOD.to);
    const seconds = getMockStore()
      .payout.filter(
        (row) =>
          row.status === "SUCCESS" &&
          Date.parse(row.created_at) >= from &&
          Date.parse(row.created_at) < to
      )
      .map((row) => (Date.parse(row.completed_at!) - Date.parse(row.submitted_at!)) / 1000)
      .sort((a, b) => a - b);
    const rank = (percent: number) => seconds[Math.ceil((percent / 100) * seconds.length) - 1];
    expect(seconds.length).toBeGreaterThan(5);
    expect(data.completion_seconds).toEqual({
      count: seconds.length,
      p50: rank(50),
      p95: rank(95),
    });
  });

  it("is empty, with null rates, for a period without payouts", async () => {
    const data = await dashboard({
      from: "2020-01-01T00:00:00.000Z",
      to: "2020-01-02T00:00:00.000Z",
    });
    expect(data.payouts).toEqual({ total: 0, by_status: {}, by_rail: [] });
    expect(data.provider_success).toEqual([]);
    expect(data.paid_out).toEqual([]);
    expect(data.success_rate).toEqual({ success: 0, ended: 0, rate_bps: null });
    expect(data.completion_seconds).toEqual({ count: 0, p50: null, p95: null });
    expect(data.failure_codes).toEqual([]);
  });
});

describe("GET /payouts/dashboard: series (analytics)", () => {
  it("has a bucket per EAT day over 30 days, adding up to the period's figures", async () => {
    // A closed period (the 30 days to yesterday): compared with the whole previous one. While a
    // period runs, the previous one is cut to the same elapsed time (dashboard-previous.test.ts).
    const yesterday = new Date(Date.parse(`${eatToday()}T00:00:00.000Z`) - DAY)
      .toISOString()
      .slice(0, 10);
    const first = new Date(Date.parse(`${yesterday}T00:00:00.000Z`) - 29 * DAY)
      .toISOString()
      .slice(0, 10);
    const range = eatDayToUtcRange(first, yesterday);
    const data = await dashboard(range);
    expect(data.series.unit).toBe("day");
    expect(data.series.buckets).toHaveLength(30);
    expect(data.series.buckets[0].start).toBe(range.from);
    const buckets = data.series.buckets;
    for (const paid of data.paid_out)
      expect(
        sum(
          buckets.flatMap((bucket) =>
            bucket.paid.filter((item) => item.currency === paid.currency).map((item) => item.amount)
          )
        )
      ).toBe(paid.amount);
    const busy = buckets.filter((bucket) => bucket.success_rate_bps !== null);
    expect(busy.length).toBeGreaterThan(5);
    for (const bucket of busy.slice(0, 3)) {
      const day = {
        from: bucket.start,
        to: new Date(Date.parse(bucket.start) + DAY).toISOString(),
      };
      expect(bucket.success_rate_bps).toBe((await dashboard(day)).success_rate.rate_bps);
    }
  });

  it("gives the previous period of equal length, with figures as if asked for it directly", async () => {
    // A closed period (the 30 days to yesterday): compared with the whole previous one. While a
    // period runs, the previous one is cut to the same elapsed time (dashboard-previous.test.ts).
    const yesterday = new Date(Date.parse(`${eatToday()}T00:00:00.000Z`) - DAY)
      .toISOString()
      .slice(0, 10);
    const first = new Date(Date.parse(`${yesterday}T00:00:00.000Z`) - 29 * DAY)
      .toISOString()
      .slice(0, 10);
    const range = eatDayToUtcRange(first, yesterday);
    const data = await dashboard(range);
    expect(data.previous.to).toBe(range.from);
    expect(Date.parse(data.previous.to) - Date.parse(data.previous.from)).toBe(30 * DAY);
    const asked = await dashboard({ from: data.previous.from, to: data.previous.to });
    for (const key of ["paid_out", "success_rate", "completion_seconds"] as const)
      expect(data.previous[key], key).toEqual(asked[key]);
    expect(data.previous.paid_out.length).toBeGreaterThan(0);
    expect(data.previous.series.buckets.map((bucket) => bucket.paid)).toEqual(
      asked.series.buckets.map((bucket) => bucket.paid)
    );
  });

  it("uses hours for one EAT day", async () => {
    const data = await dashboard(eatDayToUtcRange(eatToday()));
    expect(data.series.unit).toBe("hour");
    expect(data.series.buckets).toHaveLength(24);
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eatDayToUtcRange, eatToday } from "../time";
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

// `GET /ledger/dashboard` (contract → Finance dashboard, FIN-09): every figure equals what the
// screen it opens shows, by that screen's own rules. The period moves the revenue figures only.

const FINANCE = "peter.omondi";
const CEO = "samuel.kariuki";
const ADMIN = "john.doe";
const DAY = 86_400_000;

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10);
/** EAT days as the instants the portal sends. */
const days = (fromDay: string, toDay: string) => eatDayToUtcRange(fromDay, toDay);

type Reply<T = unknown> = { resultCode: number; success: boolean; data: T };
type Revenue = {
  currency: string;
  collection_fees: string;
  payout_fees: string;
  fees: string;
  provider_charges: string;
  net_revenue: string;
  matches_ledger: boolean;
};
type Buckets = { start: string; net_revenue: { currency: string; amount: string }[] }[];
type Dashboard = {
  checked_at: string;
  revenue: Revenue[];
  series: { unit: string; buckets: Buckets };
  previous: { from: string; to: string; revenue: Revenue[]; series: { buckets: Buckets } };
  reconciliation: { breaks: number; checks: { check: string; breaks: number }[] };
  adjustments: { waiting: number; oldest_prepared_at: string | null };
  expired_holds: {
    count: number;
    held: { currency: string; amount: string }[];
    oldest_expired_at: string | null;
  };
  in_transit: {
    currency: string;
    left_over: string;
    left_over_since: string | null;
    open_sweeps: number;
    open_amount: string;
    oldest_open_since: string | null;
  }[];
};

function call<T = unknown>(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  extra: { query?: Record<string, string>; body?: unknown } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    query: extra.query,
    body: extra.body,
    correlationId: "finance-dashboard-test",
    token: issueMockToken(idOf(as)),
    idempotencyKey: method === "GET" ? undefined : crypto.randomUUID(),
  }) as Promise<Reply<T>>;
}
const dashboard = (query: Record<string, string>, as = FINANCE) =>
  call<Dashboard>(as, "GET", "/ledger/dashboard", "/ledger/dashboard", { query });
const get = async <T>(path: string, routeTemplate: ApiRequest["routeTemplate"], query = {}) =>
  (await call<T>(FINANCE, "GET", path, routeTemplate, { query })).data;

/** The seed runs from about 61 days ago to now. */
const LAST_90 = () => days(shift(eatToday(), -89), eatToday());

beforeEach(() => resetMockStore());

describe("who reads it", () => {
  it("opens for ledger viewers, read-only teams included, and no one else", async () => {
    expect((await dashboard(LAST_90())).resultCode).toBe(200);
    expect((await dashboard(LAST_90(), CEO)).resultCode).toBe(200);
    expect((await dashboard(LAST_90(), ADMIN)).resultCode).toBe(403);
  });
});

describe("the period", () => {
  it("is refused when missing, reversed or longer than 366 days", async () => {
    const today = eatToday();
    for (const query of [
      {},
      { from: LAST_90().to, to: LAST_90().from },
      days(shift(today, -366), today),
      { ...LAST_90(), page: "1" },
    ])
      expect((await dashboard(query)).resultCode, JSON.stringify(query)).toBe(422);
    expect((await dashboard(days(shift(today, -365), today))).resultCode).toBe(200);
  });
});

describe("revenue (FIN-08's figures)", () => {
  type Totals = Omit<Revenue, "matches_ledger"> & {
    fee_difference: string;
    charge_difference: string;
  };
  const revenueOf = async (range: { from: string; to: string }) =>
    (await get<{ totals: Totals[] }>("/ledger/revenue", "/ledger/revenue", range)).totals;
  const asDashboard = (totals: Totals[]) =>
    totals
      .map((row) => ({
        currency: row.currency,
        collection_fees: row.collection_fees,
        payout_fees: row.payout_fees,
        fees: row.fees,
        provider_charges: row.provider_charges,
        net_revenue: row.net_revenue,
        matches_ledger: row.fee_difference === "0" && row.charge_difference === "0",
      }))
      .sort((a, b) => Number(BigInt(b.fees) - BigInt(a.fees)));

  it("equals revenue and costs for the same period, largest fees first", async () => {
    const range = LAST_90();
    const data = (await dashboard(range)).data;
    expect(data.revenue.length).toBeGreaterThan(0);
    expect(data.revenue).toEqual(asDashboard(await revenueOf(range)));
  });

  it("flags a currency whose records differ from the ledger, as FIN-08 shows a break", async () => {
    // The seeded returned payout's provider charge was never posted: a deliberate FIN-08 break.
    const kes = (await dashboard(LAST_90())).data.revenue.find((row) => row.currency === "KES")!;
    expect(kes.matches_ledger).toBe(false);
  });

  it("compares with the period of equal length that ends where this one starts", async () => {
    // A closed period (the 30 days to yesterday): compared with the whole previous one. While a
    // period runs, the previous one is cut to the same elapsed time (dashboard-previous.test.ts).
    const range = days(shift(eatToday(), -30), shift(eatToday(), -1));
    const { previous } = (await dashboard(range)).data;
    const span = Date.parse(range.to) - Date.parse(range.from);
    expect(previous.to).toBe(range.from);
    expect(Date.parse(previous.from)).toBe(Date.parse(range.from) - span);
    expect(previous.revenue).toEqual(
      asDashboard(await revenueOf({ from: previous.from, to: previous.to }))
    );
  });

  it("buckets net revenue by hour for one day and by day for longer, every bucket present", async () => {
    const today = eatToday();
    const day = (await dashboard(days(today, today))).data;
    expect(day.series.unit).toBe("hour");
    expect(day.series.buckets).toHaveLength(24);
    expect(day.previous.series.buckets).toHaveLength(24);
    const month = (await dashboard(days(shift(today, -29), today))).data;
    expect(month.series.unit).toBe("day");
    expect(month.series.buckets).toHaveLength(30);
    expect(month.previous.series.buckets).toHaveLength(30);
  });

  it("splits the period's net revenue across its buckets exactly", async () => {
    const data = (await dashboard(LAST_90())).data;
    for (const row of data.revenue) {
      const bucketed = data.series.buckets
        .flatMap((bucket) => bucket.net_revenue)
        .filter((item) => item.currency === row.currency)
        .reduce((sum, item) => sum + BigInt(item.amount), BigInt(0));
      expect(String(bucketed), row.currency).toBe(row.net_revenue);
    }
  });
});

describe("what waits for finance now", () => {
  it("counts reconciliation breaks over the page's default 7 days, whatever the period", async () => {
    const today = eatToday();
    const summary = await get<{ checks: { check: string; breaks: number }[] }>(
      "/ledger/reconciliation",
      "/ledger/reconciliation",
      days(shift(today, -6), today)
    );
    const expected = summary.checks.map(({ check, breaks }) => ({ check, breaks }));
    for (const range of [days(today, today), LAST_90()]) {
      const { reconciliation } = (await dashboard(range)).data;
      expect(reconciliation.checks).toEqual(expected);
      expect(reconciliation.breaks).toBe(expected.reduce((sum, item) => sum + item.breaks, 0));
    }
    expect(expected.some((item) => item.breaks > 0)).toBe(true);
  });

  it("counts adjustments waiting for approval as the waiting list does, with the oldest", async () => {
    const list = await get<{ totalItems: number; items: { created_at: string }[] }>(
      "/ledger/adjustments",
      "/ledger/adjustments",
      { status: "PENDING_APPROVAL", pageSize: "100" }
    );
    const { adjustments } = (await dashboard(LAST_90())).data;
    expect(list.totalItems).toBeGreaterThan(0);
    expect(adjustments.waiting).toBe(list.totalItems);
    expect(adjustments.oldest_prepared_at).toBe(
      list.items.map((item) => item.created_at).sort()[0]
    );
  });

  it("counts expired holds as the holds list does with expired=true, with the money held", async () => {
    // Make one ACTIVE hold expired, so the figure is not zero by chance.
    const hold = getMockStore().ledger_hold.find((row) => row.status === "ACTIVE")!;
    hold.expires_at = new Date(Date.now() - 3 * DAY).toISOString();
    const list = await get<{
      totalItems: number;
      items: { expires_at: string }[];
      money: { held: { currency: string; amount: string }[] };
    }>("/ledger/holds", "/ledger/holds", { expired: "true", pageSize: "100" });
    const { expired_holds } = (await dashboard(LAST_90())).data;
    expect(expired_holds.count).toBe(list.totalItems);
    expect(expired_holds.held).toEqual(
      list.money.held.map(({ currency, amount }) => ({ currency, amount }))
    );
    expect(expired_holds.oldest_expired_at).toBe(
      list.items.map((item) => item.expires_at).sort()[0]
    );
  });

  it("has no oldest when nothing waits", async () => {
    getMockStore().ledger_adjustment = [];
    for (const hold of getMockStore().ledger_hold) hold.expires_at = null;
    const data = (await dashboard(LAST_90())).data;
    expect(data.adjustments).toEqual({ waiting: 0, oldest_prepared_at: null });
    expect(data.expired_holds).toEqual({ count: 0, held: [], oldest_expired_at: null });
  });

  it("shows float in transit as the float page does, with the sweeps on their way", async () => {
    const clearing = getMockStore().ledger_account.find(
      (row) => row.account_type === "COLLECTION_CLEARING" && BigInt(row.balance) > BigInt(1000)
    )!;
    const started = await call(FINANCE, "POST", "/ledger/float/sweeps", "/ledger/float/sweeps", {
      body: {
        clearing_account_id: clearing.id,
        amount: "1000",
        reference: "FT2631700042",
        description: "Weekly sweep",
      },
    });
    expect(started.resultCode).toBe(201);
    const position = await get<{
      in_transit: Omit<Dashboard["in_transit"][number], "open_sweeps">[];
      open_sweeps: { currency: string }[];
    }>("/ledger/float", "/ledger/float");
    const { in_transit } = (await dashboard(LAST_90())).data;
    expect(in_transit).toEqual(
      position.in_transit.map((row) => ({
        currency: row.currency,
        left_over: row.left_over,
        left_over_since: row.left_over_since,
        open_sweeps: position.open_sweeps.filter((sweep) => sweep.currency === row.currency).length,
        open_amount: row.open_amount,
        oldest_open_since: row.oldest_open_since,
      }))
    );
    expect(in_transit.find((row) => row.currency === clearing.currency)?.open_sweeps).toBe(1);
  });
});

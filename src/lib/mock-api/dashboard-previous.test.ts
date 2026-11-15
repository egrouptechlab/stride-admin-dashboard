import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { eatDayToUtcRange, eatToday } from "../time";
import { handleMockRequest } from "./handlers";
import { previousCut } from "./routes/dashboard";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Running periods (contract → Collections, Payouts and Finance dashboards, approved 2026-11-15):
// while a period is still running, the previous one is cut to the same elapsed time, so this
// morning is compared with yesterday morning, not all of yesterday. Its buckets stay whole.

const DAY = 86_400_000;
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
const shift = (day: string, days: number) =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + days * DAY).toISOString().slice(0, 10);

type Reply = {
  resultCode: number;
  data: Record<string, unknown> & {
    series: { buckets: unknown[] };
    previous: Record<string, unknown> & {
      from: string;
      to: string;
      series: { buckets: unknown[] };
    };
  };
};
const ROUTES: {
  path: ApiRouteTemplate;
  as: string;
  figures: string[];
}[] = [
  {
    path: "/collections/dashboard",
    as: "faith.njeri",
    figures: ["collected", "auto_matched", "push_rate", "time_to_pay_seconds"],
  },
  {
    path: "/payouts/dashboard",
    as: "mercy.wambui",
    figures: ["paid_out", "success_rate", "completion_seconds"],
  },
  { path: "/ledger/dashboard", as: "peter.omondi", figures: ["revenue"] },
];
const get = (path: ApiRouteTemplate, as: string, query: { from: string; to: string }) =>
  handleMockRequest({
    method: "GET",
    path,
    routeTemplate: path,
    query,
    correlationId: "dashboard-previous-test",
    token: issueMockToken(idOf(as)),
  }) as Promise<Reply>;

beforeEach(() => resetMockStore());

describe("previousCut", () => {
  it("cuts the previous period at the same elapsed time while this one runs", () => {
    // Today from 00:00, at 10:40: yesterday from 00:00 to 10:40.
    const from = Date.parse("2026-11-14T21:00:00Z");
    const to = from + DAY;
    const now = from + (10 * 60 + 40) * 60_000;
    expect(previousCut(from, to, now)).toEqual({
      start: from - DAY,
      end: from - DAY + (now - from),
    });
  });

  it("leaves a closed period, or one not started, compared with the whole previous period", () => {
    const from = Date.parse("2026-11-01T21:00:00Z");
    const to = from + 7 * DAY;
    expect(previousCut(from, to, to + 1)).toEqual({ start: from - 7 * DAY, end: from });
    expect(previousCut(from, to, from - 1)).toEqual({ start: from - 7 * DAY, end: from });
  });
});

describe.each(ROUTES)("$path", ({ path, as, figures }) => {
  it("compares a running period with the previous one cut to the same elapsed time", async () => {
    const today = eatToday();
    const range = eatDayToUtcRange(shift(today, -6), today);
    const asked = Date.now();
    const { data } = await get(path, as, range);
    const elapsed = asked - Date.parse(range.from);
    const cut = Date.parse(data.previous.to);
    expect(data.previous.from).toBe(new Date(Date.parse(range.from) - 7 * DAY).toISOString());
    expect(cut - Date.parse(data.previous.from)).toBeGreaterThanOrEqual(elapsed);
    expect(cut - Date.parse(data.previous.from)).toBeLessThan(elapsed + 5_000);
    // The previous figures are exactly that range's own figures.
    const closed = (await get(path, as, { from: data.previous.from, to: data.previous.to })).data;
    for (const figure of figures) expect(data.previous[figure], figure).toEqual(closed[figure]);
    // The dashed line keeps the whole previous period's shape.
    expect(data.previous.series.buckets).toHaveLength(data.series.buckets.length);
  });

  it("compares a closed period with the whole previous period", async () => {
    const today = eatToday();
    const range = eatDayToUtcRange(shift(today, -13), shift(today, -7));
    const { data } = await get(path, as, range);
    expect(data.previous.to).toBe(range.from);
  });
});

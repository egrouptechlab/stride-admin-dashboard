import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";

// `GET /collections/pushes` (contract → STK pushes): every push attempt, read-only.

type Push = {
  id: number;
  attempt_no: number;
  request: { public_id: string; merchant_transaction_id: string; status: string };
  merchant_id: number;
  merchant_name: string;
  paybill: { id: number; shortcode: string };
  provider: { code: string; name: string };
  payer_msisdn: string;
  payer_msisdn_masked: string;
  amount: string;
  currency: string;
  status: string;
  provider_result_code: string | null;
  provider_request_id: string | null;
  sent_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
};
type Page = { items: Push[]; totalItems: number; totals: Record<string, number> };

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
function call(query: Record<string, string> = {}, as = "faith.njeri") {
  return handleMockRequest({
    method: "GET",
    path: "/collections/pushes",
    routeTemplate: "/collections/pushes",
    query,
    correlationId: "pushes-test",
    token: issueMockToken(idOf(as)),
  });
}
const list = async (query: Record<string, string> = {}) => (await call(query)).data as Page;
const ENDED = new Set(["SUCCESS", "FAILED", "TIMED_OUT", "CANCELLED_BY_USER"]);

beforeEach(() => resetMockStore());

describe("GET /collections/pushes (STK pushes)", () => {
  it("needs psp.collection.view and refuses unknown filters or sorts", async () => {
    expect((await call({}, "mercy.wambui")).resultCode).toBe(403);
    expect((await call({ payer_msisdn: "254722334455" })).resultCode).toBe(422);
    expect((await call({ sort: "payer_msisdn:asc" })).resultCode).toBe(422);
  });

  it("lists every push attempt, newest sent first, with totals per status over the whole list", async () => {
    const page = await list({ pageSize: "100" });
    expect(page.totalItems).toBe(getMockStore().push_attempt.length);
    const sent = page.items.map((row) => row.sent_at ?? "");
    expect(sent).toEqual([...sent].sort().reverse());
    expect(Object.values(page.totals).reduce((a, b) => a + b, 0)).toBe(page.totalItems);
    expect((await list({ status: "SUCCESS" })).totals).toEqual(page.totals);
  });

  it("shows the payer's full number beside the masked one, as payment requests do", async () => {
    const row = (await list()).items[0];
    expect(row.payer_msisdn).toMatch(/^254\d{9}$/);
    expect(row.payer_msisdn_masked.endsWith(row.payer_msisdn.slice(-4))).toBe(true);
    expect(row.payer_msisdn_masked).not.toContain(row.payer_msisdn.slice(0, 6));
  });

  it("gives an ended push its end time and duration, and a live one neither", async () => {
    const rows = (await list({ pageSize: "100" })).items;
    for (const row of rows) {
      if (ENDED.has(row.status)) {
        expect(row.ended_at, String(row.id)).not.toBeNull();
        expect(row.duration_seconds).toBe(
          Math.round((Date.parse(row.ended_at!) - Date.parse(row.sent_at!)) / 1000)
        );
      } else {
        expect(row.ended_at).toBeNull();
        expect(row.duration_seconds).toBeNull();
      }
    }
    expect(rows.some((row) => !ENDED.has(row.status))).toBe(true);
  });

  it("filters by status, merchant, paybill, result code, period and search", async () => {
    const all = (await list({ pageSize: "100" })).items;
    const sample = all.find((row) => row.status === "TIMED_OUT")!;
    for (const [key, value, pick] of [
      ["status", "TIMED_OUT", (row: Push) => row.status],
      ["merchant_id", String(sample.merchant_id), (row: Push) => String(row.merchant_id)],
      ["collection_account_id", String(sample.paybill.id), (row: Push) => String(row.paybill.id)],
      ["result_code", sample.provider_result_code!, (row: Push) => row.provider_result_code],
    ] as const) {
      const rows = (await list({ [key]: value, pageSize: "100" })).items;
      expect(rows.length, key).toBeGreaterThan(0);
      expect(
        rows.every((row) => pick(row) === value),
        key
      ).toBe(true);
    }
    const from = sample.sent_at!;
    const to = new Date(Date.parse(from) + 1000).toISOString();
    expect((await list({ from, to })).items.map((row) => row.id)).toContain(sample.id);
    expect(
      (await list({ search: sample.request.merchant_transaction_id })).items.every(
        (row) => row.request.merchant_transaction_id === sample.request.merchant_transaction_id
      )
    ).toBe(true);
  });

  it("sorts by amount as exact whole units", async () => {
    const amounts = (await list({ sort: "amount:desc", pageSize: "100" })).items.map((row) =>
      BigInt(row.amount)
    );
    expect(amounts).toEqual([...amounts].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
  });
});

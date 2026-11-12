import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Row = Record<string, unknown>;

function call(
  path: string,
  routeTemplate: ApiRouteTemplate,
  query: Record<string, string> = {},
  as = "faith.njeri",
  method: "GET" | "POST" = "GET"
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    query,
    body: method === "POST" ? {} : undefined,
    correlationId: "messages-test",
    token: issueMockToken(idOf(as)),
  });
}
const list = (query: Record<string, string> = {}) =>
  call("/collections/messages", "/collections/messages", query);
const items = async (query: Record<string, string> = {}) =>
  ((await list(query)).data as { items: Row[] }).items;

beforeEach(() => resetMockStore());

describe("GET /collections/messages (COL-03)", () => {
  it("lists every message newest first, with decision totals over the whole log", async () => {
    const reply = (await list({ decision: "ACCEPTED" })).data as {
      items: Row[];
      totals: Record<string, number>;
    };
    const times = reply.items.map((row) => Date.parse(row.created_at as string));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(reply.totals.SUSPENSE).toBeGreaterThan(0);
    expect(reply.items.every((row) => row.decision === "ACCEPTED")).toBe(true);
  });

  it("keeps what the customer typed and the amount exactly as sent, cents included", async () => {
    const [fractional] = await items({ search: "SJKA1B2C3D" });
    expect(fractional).toMatchObject({
      raw_amount: "1500.50",
      bill_ref_raw: "ACME#INV77",
      reason_code: "FRACTIONAL_AMOUNT",
    });
  });

  it("shows the payer's full number beside the masked one (decided 2026-11-12)", async () => {
    const [row] = await items({ search: "SJK4M2RT7Q", stage: "CONFIRMATION" });
    expect(row).toMatchObject({ payer_msisdn: "254711002233", payer_msisdn_masked: "••••••2233" });
  });

  it("filters by paybill, stage, decision and reason, and searches what was typed", async () => {
    expect(
      (await items({ collection_account_id: "2" })).every(
        (row) => (row.paybill as Row).shortcode === "400300"
      )
    ).toBe(true);
    expect((await items({ stage: "VALIDATION" })).every((row) => row.stage === "VALIDATION")).toBe(
      true
    );
    expect((await items({ reason_code: "UNKNOWN_REFERENCE" })).length).toBeGreaterThan(0);
    expect((await items({ search: "acme#" })).map((row) => row.bill_ref_raw)).toEqual([
      "ACME#INV77",
    ]);
  });

  it("names the matched service and reference when the message matched", async () => {
    const [row] = await items({ search: "SJK5N8WQ3R", stage: "CONFIRMATION" });
    expect(row).toMatchObject({
      match_method: "GENERATED_REFERENCE",
      matched_reference_code: "712044963",
      matched_service: {
        merchant_name: "Baraka Hardware",
        service_code: "BARAKA_SALES",
        merchant_id: 2,
      },
    });
  });

  it("sorts by raw amount and refuses a field it doesn't sort by", async () => {
    const amounts = (await items({ sort: "raw_amount:desc" })).map((row) => Number(row.raw_amount));
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect((await list({ sort: "payer_msisdn:asc" })).resultCode).toBe(422);
  });

  it("opens one message with its raw payload, payment and suspense case", async () => {
    const [row] = await items({ search: "SJK4M2RT7Q", stage: "CONFIRMATION" });
    const detail = (await call(`/collections/messages/${row.id}`, "/collections/messages/:id"))
      .data as Row;
    expect(detail).toMatchObject({
      raw_payload: expect.objectContaining({ TransID: "SJK4M2RT7Q" }),
      received_payment: expect.objectContaining({ status: "SUSPENSE" }),
      suspense_case: expect.objectContaining({ id: 1 }),
    });
  });

  it("is read-only and needs psp.collection.view", async () => {
    expect(
      (await call("/collections/messages", "/collections/messages", {}, "faith.njeri", "POST"))
        .resultCode
    ).toBe(422);
    expect(
      (await call("/collections/messages", "/collections/messages", {}, "mercy.wambui")).resultCode
    ).toBe(403);
  });
});

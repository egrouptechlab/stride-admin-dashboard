import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);

const AGENT = "faith.njeri";
// An Admin: staff and roles only, no area.
const ADMIN = "john.doe";

function get(
  path: string,
  routeTemplate: ApiRouteTemplate,
  query: Record<string, string | number> = {},
  as = AGENT
) {
  return handleMockRequest({
    method: "GET",
    path,
    routeTemplate,
    query,
    correlationId: "collections-test",
    token: tokenFor(as),
  });
}

type Row = Record<string, unknown>;
const items = (reply: { data: unknown }) => (reply.data as { items: Row[] }).items;

beforeEach(() => resetMockStore());

describe("collections routes are read-only and need psp.collection.view", () => {
  it("refuses a user without the code", async () => {
    expect(
      (await get("/collections/requests", "/collections/requests", {}, ADMIN)).resultCode
    ).toBe(403);
    expect((await get("/collections/options", "/collections/options", {}, ADMIN)).resultCode).toBe(
      403
    );
  });

  it("refuses writes", async () => {
    const reply = await handleMockRequest({
      method: "POST",
      path: "/collections/requests",
      routeTemplate: "/collections/requests",
      correlationId: "collections-test",
      token: tokenFor(AGENT),
      body: {},
    });
    expect(reply.resultCode).toBe(422);
  });

  it("serves the paybills for filters and the lookup", async () => {
    const reply = await get("/collections/options", "/collections/options");
    expect((reply.data as { paybills: Row[] }).paybills).toContainEqual(
      expect.objectContaining({
        id: 1,
        shortcode: "400200",
        provider_name: "Safaricom M-Pesa",
        currency: "KES",
      })
    );
  });
});

describe("GET /collections/requests (COL-01)", () => {
  it("lists newest first with money as whole-unit strings", async () => {
    const rows = items(await get("/collections/requests", "/collections/requests"));
    const times = rows.map((row) => Date.parse(row.created_at as string));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    for (const row of rows) expect(row.amount).toMatch(/^\d+$/);
    expect(JSON.stringify(rows)).not.toMatch(/_hmac|_enc/);
  });

  it("shows the payer's full number on payment requests (decided 2026-11-12)", async () => {
    const invoice = items(
      await get("/collections/requests", "/collections/requests", { search: "inv-2026-1187" })
    )[0];
    expect(invoice).toMatchObject({
      payer_msisdn: "254722334455",
      payer_msisdn_masked: "••••••4455",
    });
    const rows = items(
      await get("/collections/requests", "/collections/requests", { pageSize: "100" })
    );
    for (const row of rows) expect(row.payer_msisdn).toMatch(/^254\d{9}$/);
  });

  it("keeps received payments masked: the decision covers payment requests only", async () => {
    const payments = items(await get("/collections/payments", "/collections/payments"));
    expect(JSON.stringify(payments)).not.toMatch(/254722334455|payer_msisdn"/);
  });

  it("names each request's provider and splits its fee into provider charge and PSP commission", async () => {
    const rows = items(await get("/collections/requests", "/collections/requests"));
    const providers = new Set(rows.map((row) => (row.provider as { name: string }).name));
    expect(providers).toEqual(new Set(["Safaricom M-Pesa", "Airtel Money"]));
    for (const row of rows) {
      expect(row.provider).toEqual({
        code: expect.stringMatching(/^(SAFKE|AIRTELKE)$/),
        name: expect.any(String),
      });
      // The collection service sends the split; it always adds up to the fee.
      expect(BigInt(row.provider_charge as string) + BigInt(row.psp_commission as string)).toBe(
        BigInt(row.fee_amount as string)
      );
    }
  });

  it("filters by status and searches by transaction id or reference code", async () => {
    const pending = items(
      await get("/collections/requests", "/collections/requests", { status: "PENDING" })
    );
    expect(pending.length).toBeGreaterThan(0);
    expect(pending.every((row) => row.status === "PENDING")).toBe(true);
    const byTxn = items(
      await get("/collections/requests", "/collections/requests", { search: "inv-2026-1187" })
    );
    expect(byTxn.map((row) => row.merchant_transaction_id)).toEqual(["INV-2026-1187"]);
    const byRef = items(
      await get("/collections/requests", "/collections/requests", { search: "712044963" })
    );
    expect(byRef.map((row) => row.reference_code)).toEqual(["712044963"]);
  });

  it("refuses a filter the list doesn't support", async () => {
    expect(
      (await get("/collections/requests", "/collections/requests", { payer: "0722" })).resultCode
    ).toBe(422);
  });

  it("returns a request's attempts with their events oldest first, its payment and webhooks", async () => {
    const reply = await get(
      "/collections/requests/0193a2b4-7c1d-7e2f-9a10-3b4c5d6e7f80",
      "/collections/requests/:publicId"
    );
    const detail = reply.data as Row & { attempts: (Row & { events: Row[] })[]; webhooks: Row[] };
    expect(detail).toMatchObject({
      merchant_transaction_id: "INV-2026-1187",
      reference: expect.objectContaining({ reference_code: "482913859" }),
      received_payment: expect.objectContaining({ provider_transaction_id: "SJK3L9XQ2P" }),
    });
    const events = detail.attempts[0].events.map((event) => event.to_status);
    expect(events).toEqual(["CREATED", "SENT", "SUCCESS"]);
    expect(detail.webhooks[0]).toMatchObject({
      event_type: "PAYMENT_SUCCESS",
      status: "DELIVERED",
    });
  });

  it("404s an unknown request", async () => {
    expect(
      (await get("/collections/requests/nope", "/collections/requests/:publicId")).resultCode
    ).toBe(404);
  });
});

describe("GET /collections/payments (COL-01)", () => {
  it("filters by source and by posted to the ledger or not", async () => {
    const c2b = items(
      await get("/collections/payments", "/collections/payments", { source: "C2B" })
    );
    expect(c2b.length).toBeGreaterThan(0);
    expect(c2b.every((row) => row.source === "C2B")).toBe(true);
    const unposted = items(
      await get("/collections/payments", "/collections/payments", { posted: "false" })
    );
    expect(unposted.length).toBeGreaterThan(0);
    expect(unposted.every((row) => row.ledger_entry_id === null)).toBe(true);
  });

  it("shows one payment with both the STK callback's and the C2B confirmation's messages", async () => {
    const list = items(
      await get("/collections/payments", "/collections/payments", { search: "SJK3L9XQ2P" })
    );
    expect(list).toHaveLength(1);
    const detail = (
      await get(`/collections/payments/${list[0].public_id}`, "/collections/payments/:publicId")
    ).data as Row & { messages: Row[]; request: Row | null };
    expect(detail.source).toBe("PUSH");
    expect(detail.request).toMatchObject({ merchant_transaction_id: "INV-2026-1187" });
    expect(detail.messages.map((message) => message.stage)).toEqual(["CONFIRMATION"]);
  });

  it("links a suspense payment to its case and leaves it unallocated", async () => {
    const list = items(
      await get("/collections/payments", "/collections/payments", {
        status: "SUSPENSE",
        search: "SJK4M2RT7Q",
      })
    );
    const detail = (
      await get(`/collections/payments/${list[0].public_id}`, "/collections/payments/:publicId")
    ).data as Row;
    expect(detail).toMatchObject({
      merchant_id: null,
      service_code: null,
      suspense_case: expect.objectContaining({ reason_code: "UNKNOWN_REFERENCE", status: "OPEN" }),
    });
  });
});

describe("GET /collections/paybills/:id/references/:code (COL-02)", () => {
  const lookup = (paybill: number, code: string) =>
    get(
      `/collections/paybills/${paybill}/references/${code}`,
      "/collections/paybills/:id/references/:code"
    );

  it("finds a reference within its paybill, with its request and payments", async () => {
    const reply = await lookup(1, "712044963");
    expect(reply.data).toMatchObject({
      reference_code: "712044963",
      paybill: expect.objectContaining({ shortcode: "400200" }),
      status: "CONSUMED",
      request: expect.objectContaining({ merchant_transaction_id: "BRK-POS-0091" }),
      payments: [expect.objectContaining({ provider_transaction_id: "SJK5N8WQ3R" })],
    });
  });

  it("takes a 6-digit code, as the database allows", async () => {
    expect((await lookup(1, "482918")).resultCode).toBe(200);
  });

  it("404s a code that only exists on another paybill", async () => {
    expect((await lookup(2, "712044963")).resultCode).toBe(404);
  });

  it("refuses a code failing the shape or the Damm check", async () => {
    expect(await lookup(1, "712044964")).toMatchObject({
      resultCode: 422,
      errorCode: "INVALID_REFERENCE",
    });
    expect(await lookup(1, "12345")).toMatchObject({
      resultCode: 422,
      errorCode: "INVALID_REFERENCE",
    });
  });
});

describe("sorting and totals for the stat tiles (CREAW lists)", () => {
  it("sorts payment requests by amount and refuses a field it doesn't sort by", async () => {
    const rows = items(
      await get("/collections/requests", "/collections/requests", { sort: "amount:desc" })
    );
    const amounts = rows.map((row) => Number(row.amount));
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    expect(
      (await get("/collections/requests", "/collections/requests", { sort: "payer_msisdn:asc" }))
        .resultCode
    ).toBe(422);
  });

  it("counts requests by status over the whole list, whatever the filter", async () => {
    const reply = (
      await get("/collections/requests", "/collections/requests", { status: "PENDING" })
    ).data as {
      totals: Record<string, number>;
      totalItems: number;
    };
    const everyStatus: Record<string, number> = {};
    for (const row of getMockStore().payment_request)
      everyStatus[row.status] = (everyStatus[row.status] ?? 0) + 1;
    expect(Object.keys(everyStatus).length).toBeGreaterThan(1);
    expect(reply.totals).toEqual(everyStatus);
    expect(reply.totalItems).toBe(everyStatus.PENDING);
  });

  it("counts received payments by status and those not yet posted", async () => {
    const reply = (
      await get("/collections/payments", "/collections/payments", { sort: "received_at:asc" })
    ).data as {
      items: Row[];
      totals: Record<string, number>;
      unposted: number;
    };
    const times = reply.items.map((row) => Date.parse(row.received_at as string));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(reply.totals.SUSPENSE).toBeGreaterThanOrEqual(1);
    expect(reply.unposted).toBe(1);
  });
});

describe("received payments carry their payment request and reference", () => {
  const row = async (receipt: string) =>
    items(await get("/collections/payments", "/collections/payments", { search: receipt }))[0];

  it("links a push payment to its request and reference", async () => {
    expect(await row("SJK3L9XQ2P")).toMatchObject({
      request: { merchant_transaction_id: "INV-2026-1187", public_id: expect.any(String) },
      reference_code: "482913859",
    });
  });

  it("links a paybill payment made with a request's fallback reference to that request", async () => {
    expect(await row("SJK5N8WQ3R")).toMatchObject({
      request: { merchant_transaction_id: "BRK-POS-0091" },
      reference_code: "712044963",
    });
  });

  it("leaves both empty for a payment matched another way", async () => {
    expect(await row("SJK6P2XY4T")).toMatchObject({ request: null, reference_code: null });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Collections work is the COO's (decided 2026-11-13); the CEO reads it and changes nothing.
const AGENT = "faith.njeri";
const SUPERVISOR = "daniel.kiprop";
const CEO = "samuel.kariuki";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Row = Record<string, unknown>;

// Seeded webhooks (seed-collections.ts): 1 DELIVERED (Acme), 2 FAILED (Pwani), 3 PENDING (Pwani),
// 4 DEAD (Pwani, an expired reference), 5 DEAD (Acme, a suspense allocation).

function call(
  method: "GET" | "POST",
  path: string,
  routeTemplate: ApiRouteTemplate,
  as: string,
  extra: { query?: Record<string, string>; body?: unknown } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    query: extra.query,
    body: extra.body,
    idempotencyKey: method === "POST" ? crypto.randomUUID() : undefined,
    correlationId: "webhooks-test",
    token: issueMockToken(idOf(as)),
  });
}

const list = (query: Record<string, string> = {}, as = AGENT) =>
  call("GET", "/collections/webhooks", "/collections/webhooks", as, { query });
const detail = async (id: number) =>
  (await call("GET", `/collections/webhooks/${id}`, "/collections/webhooks/:id", AGENT))
    .data as Row;
const resend = async (id: number, as = AGENT, updatedAt?: string) =>
  call("POST", `/collections/webhooks/${id}/resend`, "/collections/webhooks/:id/resend", as, {
    body: { updated_at: updatedAt ?? ((await detail(id)).updated_at as string) },
  });
const dead = (merchantId: number, as = SUPERVISOR) =>
  call(
    "GET",
    `/collections/merchants/${merchantId}/webhooks/dead`,
    "/collections/merchants/:merchantId/webhooks/dead",
    as
  );
const resendDead = (merchantId: number, expected: number, as = SUPERVISOR) =>
  call(
    "POST",
    `/collections/merchants/${merchantId}/webhooks/resend-dead`,
    "/collections/merchants/:merchantId/webhooks/resend-dead",
    as,
    { body: { expected_count: expected } }
  );

beforeEach(() => resetMockStore());

describe("GET /collections/webhooks (COL-05)", () => {
  it("lists newest first with totals, the merchant's current URL and what each is about", async () => {
    const reply = (await list()).data as { items: Row[]; totals: Record<string, number> };
    const times = reply.items.map((row) => Date.parse(row.created_at as string));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(reply.totals).toEqual({ PENDING: 1, DELIVERED: 1, FAILED: 1, DEAD: 2 });
    expect(reply.items.find((row) => row.id === 2)).toMatchObject({
      merchant_name: "Pwani Water",
      webhook_url: "https://pwani.example/hooks",
      subject: { type: "PAYMENT_REQUEST", label: "PWANI-ACC-5521", public_id: expect.any(String) },
      last_attempt: expect.objectContaining({ http_status: 503 }),
    });
    expect(reply.items.find((row) => row.id === 4)).toMatchObject({ subject: null });
  });

  it("filters by status, event and merchant", async () => {
    const deadOnes = (await list({ status: "DEAD" })).data as { items: Row[] };
    expect(deadOnes.items.map((row) => row.id).sort()).toEqual([4, 5]);
    const pwani = (await list({ merchant_id: "5", event_type: "PAYMENT_FAILED" })).data as {
      items: Row[];
    };
    expect(pwani.items.map((row) => row.id)).toEqual([2]);
  });

  it("shows the payload and every attempt, oldest first", async () => {
    const row = await detail(2);
    expect(row.payload).toEqual(
      expect.objectContaining({ merchant_transaction_id: "PWANI-ACC-5521" })
    );
    const attempts = row.attempts as Row[];
    expect(attempts.map((attempt) => attempt.attempt_no)).toEqual([1, 2, 3]);
    expect(attempts[0]).toMatchObject({ http_status: 503, error_message: expect.any(String) });
  });

  it("is refused without psp.collection.view", async () => {
    expect((await list({}, "john.doe")).resultCode).toBe(403);
  });
});

describe("resending one webhook", () => {
  it("queues a FAILED webhook again with the same key and payload", async () => {
    const before = await detail(2);
    expect((await resend(2)).resultCode).toBe(200);
    const after = await detail(2);
    expect(after).toMatchObject({
      status: "PENDING",
      idempotency_key: before.idempotency_key,
      payload: before.payload,
    });
    expect(Date.now() - Date.parse(after.next_attempt_at as string)).toBeLessThan(5_000);
    expect(getMockStore().audit_log.some((row) => row.action === "WEBHOOK_RESENT")).toBe(true);
  });

  it("refuses one that isn't FAILED or DEAD, an old version and a missing URL", async () => {
    expect(await resend(1)).toMatchObject({ resultCode: 422, errorCode: "NOT_RESENDABLE" });
    expect(await resend(2, AGENT, "2020-01-01T00:00:00Z")).toMatchObject({
      resultCode: 409,
      errorCode: "STALE_VERSION",
    });
    getMockStore().collection_merchant.find(
      (row) => row.organisation_id === 5
    )!.collection_webhook_url = null;
    expect(await resend(4)).toMatchObject({ resultCode: 422, errorCode: "NO_WEBHOOK_URL" });
  });

  it("is refused without psp.webhook.resend", async () => {
    expect((await resend(2, "samuel.kariuki")).resultCode).toBe(403);
  });
});

describe("resending a merchant's dead webhooks (COO)", () => {
  it("says how many would go and to which URL", async () => {
    expect((await dead(5)).data).toEqual({ count: 1, webhook_url: "https://pwani.example/hooks" });
  });

  it("is refused without psp.webhook.bulk_resend", async () => {
    expect((await dead(5, CEO)).resultCode).toBe(403);
    expect((await resendDead(5, 1, CEO)).resultCode).toBe(403);
  });

  it("queues every DEAD webhook of that merchant only, when the count is what was confirmed", async () => {
    const reply = await resendDead(5, 1);
    expect(reply).toMatchObject({ resultCode: 200, data: { resent: 1 } });
    expect((await detail(4)).status).toBe("PENDING");
    expect((await detail(5)).status).toBe("DEAD");
  });

  it("refuses when the count changed since it was confirmed", async () => {
    expect(await resendDead(5, 2)).toMatchObject({
      resultCode: 409,
      errorCode: "COUNT_CHANGED",
      data: { count: 1 },
    });
    expect((await detail(4)).status).toBe("DEAD");
  });
});

describe("sorting webhooks", () => {
  it("sorts by attempts, most first", async () => {
    const reply = (await list({ sort: "attempt_count:desc" })).data as { items: Row[] };
    const attempts = reply.items.map((row) => row.attempt_count as number);
    expect(attempts).toEqual([...attempts].sort((a, b) => b - a));
  });
});

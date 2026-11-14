import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Resending payout webhooks, one or a merchant's DEAD ones, is the COO's (decided 2026-11-13);
// Finance reads them.
const COO = "mercy.wambui";
const FINANCE = "joseph.mwangi";
// The CEO reads payouts and changes nothing; an Admin sees no area.
const VIEWER = "samuel.kariuki";
const NO_ACCESS = "john.doe";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Reply = Awaited<ReturnType<typeof handleMockRequest>> & { errorCode?: string };
type Row = Record<string, unknown> & { id: number; version: string };

function call(
  method: "GET" | "POST",
  path: string,
  routeTemplate: ApiRouteTemplate,
  as = COO,
  extra: { query?: Record<string, string>; body?: unknown; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    query: extra.query,
    body: extra.body,
    idempotencyKey: method === "POST" ? (extra.key ?? crypto.randomUUID()) : undefined,
    correlationId: "payout-webhooks-test",
    token: issueMockToken(idOf(as)),
  }) as Promise<Reply>;
}

const list = (query: Record<string, string> = {}, as = COO) =>
  call("GET", "/payouts/webhooks", "/payouts/webhooks", as, { query });
const detail = async (id: number, as = COO) =>
  (await call("GET", `/payouts/webhooks/${id}`, "/payouts/webhooks/:id", as)).data as Row;
const failed = () => getMockStore().payout_webhook.find((row) => row.status === "FAILED")!;
const resend = (id: number, version: string, as = COO, key = crypto.randomUUID()) =>
  call("POST", `/payouts/webhooks/${id}/resend`, "/payouts/webhooks/:id/resend", as, {
    body: { version },
    key,
  });
const deadSummary = (merchantId: number, as = COO) =>
  call(
    "GET",
    `/payouts/merchants/${merchantId}/webhooks/dead`,
    "/payouts/merchants/:merchantId/webhooks/dead",
    as
  );
const resendDead = (merchantId: number, expectedCount: number, as = COO) =>
  call(
    "POST",
    `/payouts/merchants/${merchantId}/webhooks/resend-dead`,
    "/payouts/merchants/:merchantId/webhooks/resend-dead",
    as,
    { body: { expected_count: expectedCount } }
  );

beforeEach(() => resetMockStore());

describe("payout webhook mock BFF (PAY-10)", () => {
  it("lists only payout events, newest first, with status totals and supported filters", async () => {
    const reply = await list();
    const page = reply.data as { items: Row[]; totals: Record<string, number> };
    const times = page.items.map((row) => Date.parse(row.created_at as string));
    expect(reply.resultCode).toBe(200);
    expect(
      page.items.every(
        (row) =>
          String(row.event_type).startsWith("PAYOUT_") || row.event_type === "BATCH_COMPLETED"
      )
    ).toBe(true);
    expect(times).toEqual([...times].sort((a, b) => b - a));
    expect(page.totals).toEqual({
      PENDING: expect.any(Number),
      DELIVERED: expect.any(Number),
      FAILED: expect.any(Number),
      DEAD: expect.any(Number),
    });

    const selected = await list({ status: "FAILED", event_type: "PAYOUT_FAILED" });
    expect((selected.data as { items: Row[] }).items).toEqual([
      expect.objectContaining({ status: "FAILED", event_type: "PAYOUT_FAILED" }),
    ]);
  });

  it("lets payout viewers read, and only the COO resend one or bulk-resend (PAY-10)", async () => {
    expect((await list({}, VIEWER)).resultCode).toBe(200);
    expect((await list({}, NO_ACCESS)).resultCode).toBe(403);
    expect((await resend(failed().id, "seed-v1", VIEWER)).resultCode).toBe(403);

    const summary = await deadSummary(failed().organisation_id, FINANCE);
    expect(summary.resultCode).toBe(403);
    expect((await resendDead(failed().organisation_id, 1, FINANCE)).resultCode).toBe(403);
  });

  it("returns the payload, payout subject, opaque version, and every delivery attempt", async () => {
    const row = failed();
    const reply = await call("GET", `/payouts/webhooks/${row.id}`, "/payouts/webhooks/:id");
    const webhook = reply.data as Row & { attempts: Row[]; payload: Record<string, unknown> };
    expect(reply.resultCode).toBe(200);
    expect(webhook).toMatchObject({
      id: row.id,
      event_type: "PAYOUT_FAILED",
      status: "FAILED",
      webhook_url: expect.stringMatching(/^https:\/\//),
      version: expect.any(String),
      subject: { type: "PAYOUT", public_id: expect.any(String), label: expect.any(String) },
      payload: expect.any(Object),
    });
    expect(webhook.attempts.map((attempt) => attempt.attempt_no)).toEqual(
      [...webhook.attempts]
        .map((attempt) => attempt.attempt_no)
        .sort((a, b) => Number(a) - Number(b))
    );
    expect(webhook.attempts.at(-1)).toMatchObject({
      http_status: expect.any(Number),
      attempted_at: expect.any(String),
    });
  });

  it("requeues a FAILED webhook once with its same payload and idempotency key", async () => {
    const row = failed();
    const before = await detail(row.id);
    expect(await resend(row.id, before.version, COO, "")).toMatchObject({
      resultCode: 422,
      errorCode: "IDEMPOTENCY_KEY_REQUIRED",
    });
    const key = crypto.randomUUID();
    const reply = await resend(row.id, before.version, COO, key);
    expect(reply.resultCode).toBe(200);
    const after = await detail(row.id);
    expect(after).toMatchObject({
      status: "PENDING",
      idempotency_key: before.idempotency_key,
      payload: before.payload,
      next_attempt_at: expect.any(String),
    });
    expect(after.version).not.toBe(before.version);
    expect(Date.now() - Date.parse(after.next_attempt_at as string)).toBeLessThan(5_000);

    const auditCount = getMockStore().audit_log.filter(
      (entry) => entry.action === "PAYOUT_WEBHOOK_RESENT"
    ).length;
    expect(await resend(row.id, before.version, COO, key)).toMatchObject({ resultCode: 200 });
    expect(
      getMockStore().audit_log.filter((entry) => entry.action === "PAYOUT_WEBHOOK_RESENT")
    ).toHaveLength(auditCount);
  });

  it("refuses stale, delivered, and unconfigured webhook resends", async () => {
    const row = failed();
    const current = await detail(row.id);
    expect(await resend(row.id, "old-version")).toMatchObject({
      resultCode: 409,
      errorCode: "STALE_VERSION",
      data: expect.objectContaining({ version: current.version }),
    });
    const delivered = getMockStore().payout_webhook.find(
      (webhook) => webhook.status === "DELIVERED"
    )!;
    expect(await resend(delivered.id, delivered.version)).toMatchObject({
      resultCode: 422,
      errorCode: "NOT_RESENDABLE",
    });

    getMockStore().payout_merchant.find(
      (merchant) => merchant.merchant_id === row.organisation_id
    )!.payout_webhook_url = null;
    expect(await resend(row.id, current.version)).toMatchObject({
      resultCode: 422,
      errorCode: "NO_WEBHOOK_URL",
    });
  });

  it("lets the COO confirm and bulk-resend the current DEAD count for one merchant", async () => {
    const store = getMockStore();
    const deadRows = store.payout_webhook.filter(
      (row) =>
        row.status === "DEAD" &&
        store.payout_merchant.find((merchant) => merchant.merchant_id === row.organisation_id)
          ?.payout_webhook_url
    );
    const merchantId = deadRows[0].organisation_id;
    const targetIds = deadRows
      .filter((row) => row.organisation_id === merchantId)
      .map((row) => row.id);
    const otherIds = deadRows
      .filter((row) => row.organisation_id !== merchantId)
      .map((row) => row.id);

    expect(await resendDead(merchantId, 0)).toMatchObject({
      resultCode: 422,
      errorCode: "NOTHING_TO_RESEND",
    });
    expect((await deadSummary(merchantId)).data).toMatchObject({
      count: targetIds.length,
      webhook_url: expect.stringMatching(/^https:\/\//),
    });
    expect(await resendDead(merchantId, targetIds.length + 1)).toMatchObject({
      resultCode: 409,
      errorCode: "COUNT_CHANGED",
    });
    expect(await resendDead(merchantId, targetIds.length)).toMatchObject({
      resultCode: 200,
      data: { resent: targetIds.length },
    });
    expect(
      store.payout_webhook
        .filter((row) => targetIds.includes(row.id))
        .every((row) => row.status === "PENDING")
    ).toBe(true);
    expect(
      store.payout_webhook
        .filter((row) => otherIds.includes(row.id))
        .every((row) => row.status === "DEAD")
    ).toBe(true);
  });

  it("refuses a bulk resend when the merchant has no payout webhook URL", async () => {
    const row = getMockStore().payout_webhook.find((webhook) => webhook.status === "DEAD")!;
    getMockStore().payout_merchant.find(
      (merchant) => merchant.merchant_id === row.organisation_id
    )!.payout_webhook_url = null;
    expect(await resendDead(row.organisation_id, 1)).toMatchObject({
      resultCode: 422,
      errorCode: "NO_WEBHOOK_URL",
    });
  });
});

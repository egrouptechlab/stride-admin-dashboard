import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// `/payouts/attention`, status queries and retries (contract → Payouts needing attention, PAY-04).

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);
const OPERATOR = "mercy.wambui";

const UNKNOWN = "0193a2d1-3e4f-7a5b-8c6d-7e8f9a0b1c23"; // ACME-NOV-W2-003, attempt UNKNOWN
const STUCK = "0193a2e5-5a6b-7c7d-8e8f-9a0b1c2d3e45"; // refund, ACCEPTED since 10 Nov
const RECENT = "0193a2e0-4f5a-7b6c-9d7e-8f9a0b1c2d34"; // PesaLink, SUBMITTED an hour ago
const RETRYABLE = "0193a2e8-6b7c-7d8e-9f0a-0b1c2d3e4f56"; // settlement, bank switch down
const FINAL = "0193a2d1-2d3e-7f4a-9b5c-6d7e8f9a0b12"; // failed: not an M-Pesa customer

type Item = Record<string, unknown> & {
  public_id: string;
  reason: string;
  can_status_query: boolean;
  can_retry: boolean;
  attempt: Record<string, unknown>;
  updated_at: string;
};
type Page = { items: Item[]; totals: Record<string, number> };

const list = async (query: Record<string, string | number> = {}, as = OPERATOR) =>
  (await handleMockRequest({
    method: "GET",
    path: "/payouts/attention",
    routeTemplate: "/payouts/attention",
    query,
    correlationId: "attention-test",
    token: tokenFor(as),
  })) as { resultCode: number; data: Page };

const payout = (publicId: string) =>
  getMockStore().payout.find((row) => row.public_id === publicId)!;
const attempts = (publicId: string) =>
  getMockStore()
    .payout_attempt.filter((row) => row.payout_id === payout(publicId).id)
    .sort((a, b) => a.attempt_no - b.attempt_no);

function act(
  action: "status-query" | "retry",
  publicId: string,
  as = OPERATOR,
  body: Record<string, unknown> = {},
  key = crypto.randomUUID()
) {
  return handleMockRequest({
    method: "POST",
    path: `/payouts/${publicId}/${action}`,
    routeTemplate: `/payouts/:publicId/${action}` as ApiRouteTemplate,
    correlationId: "attention-test",
    token: tokenFor(as),
    idempotencyKey: key,
    body: { updated_at: payout(publicId).updated_at, ...body },
  });
}

beforeEach(() => resetMockStore());

describe("GET /payouts/attention", () => {
  it("needs psp.payout.view", async () => {
    expect((await list({}, "john.doe")).resultCode).toBe(403);
    expect((await list({}, "samuel.kariuki")).resultCode).toBe(200);
  });

  it("lists unknown, stuck and retryable payouts, oldest attempt first, not recent ones", async () => {
    const { items, totals } = (await list({ pageSize: 100 })).data;
    const reasons = Object.fromEntries(items.map((row) => [row.public_id, row.reason]));
    expect(reasons).toMatchObject({
      [UNKNOWN]: "UNKNOWN",
      [STUCK]: "STUCK",
      [RETRYABLE]: "RETRYABLE",
    });
    expect(reasons).not.toHaveProperty(RECENT);
    const submitted = items.map((row) => String(row.attempt.submitted_at));
    expect(submitted).toEqual([...submitted].sort());
    expect(totals).toMatchObject({ UNKNOWN: 1, STUCK: 1, RETRYABLE: 1 });
    expect((await list({ reason: "STUCK" })).data.items.map((row) => row.public_id)).toEqual([
      STUCK,
    ]);
  });

  it("offers a status query while an attempt is live and a retry only after a non-final failure, never both", async () => {
    const items = (await list({ pageSize: 100 })).data.items;
    for (const row of items)
      expect(row.can_status_query && row.can_retry, row.public_id).toBe(false);
    const by = (id: string) => items.find((row) => row.public_id === id)!;
    expect(by(UNKNOWN)).toMatchObject({ can_status_query: true, can_retry: false });
    expect(by(STUCK)).toMatchObject({ can_status_query: true, can_retry: false });
    expect(by(RETRYABLE)).toMatchObject({ can_status_query: false, can_retry: true });
    expect(by(UNKNOWN).attempt).toMatchObject({
      provider_result_code: "1037",
      provider_result_desc: "DS timeout user cannot be reached",
    });
    expect(by(UNKNOWN).max_unknown_age_seconds).toBe(3600);
  });
});

describe("POST /payouts/:publicId/status-query", () => {
  it("needs psp.payout.status_query", async () => {
    expect((await act("status-query", UNKNOWN, "samuel.kariuki")).resultCode).toBe(403);
  });

  it("settles an unknown payout when the provider confirms it, capturing the hold", async () => {
    const reply = await act("status-query", UNKNOWN);
    expect(reply.resultCode).toBe(200);
    expect(reply.data).toMatchObject({ outcome: "SETTLED", status: "SUCCESS" });
    expect(payout(UNKNOWN).status).toBe("SUCCESS");
    const hold = getMockStore().ledger_hold.find(
      (row) => row.hold_reference === `payout:${payout(UNKNOWN).id}`
    );
    expect(hold?.status).toBe("CAPTURED");
    const [attempt] = attempts(UNKNOWN);
    expect(attempt).toMatchObject({
      status: "SUCCESS",
      provider_transaction_id: expect.any(String),
    });
    const store = getMockStore();
    expect(
      store.payout_attempt_event.filter((row) => row.payout_attempt_id === attempt.id).at(-1)
    ).toMatchObject({ source: "STATUS_QUERY", to_status: "SUCCESS" });
    expect(
      store.provider_payout_message.filter((row) => row.payout_attempt_id === attempt.id).at(-1)
    ).toMatchObject({ message_type: "STATUS_RESPONSE" });
    expect((await list({ pageSize: 100 })).data.items.map((row) => row.public_id)).not.toContain(
      UNKNOWN
    );
  });

  it("leaves a still-processing payout as it is, counting the check", async () => {
    const before = attempts(STUCK)[0].status_check_count;
    const reply = await act("status-query", STUCK);
    expect(reply.data).toMatchObject({ outcome: "STILL_PENDING", status: "SUBMITTED" });
    expect(attempts(STUCK)[0].status_check_count).toBe(before + 1);
  });

  it("has nothing to ask when no attempt is live", async () => {
    const reply = await act("status-query", RETRYABLE);
    expect(reply).toMatchObject({ resultCode: 409, errorCode: "NOTHING_TO_QUERY" });
  });
});

describe("POST /payouts/:publicId/retry", () => {
  it("never sends again while an attempt is live: it could pay twice", async () => {
    const reply = await act("retry", UNKNOWN);
    expect(reply).toMatchObject({ resultCode: 409, errorCode: "LIVE_ATTEMPT" });
    expect(attempts(UNKNOWN)).toHaveLength(1);
  });

  it("refuses after a final failure, and a stale version", async () => {
    expect(await act("retry", FINAL)).toMatchObject({
      resultCode: 409,
      errorCode: "FINAL_FAILURE",
    });
    expect(
      await act("retry", RETRYABLE, OPERATOR, { updated_at: "2026-01-01T00:00:00.000Z" })
    ).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
  });

  it("sends a new attempt after a non-final failure, once, with one live attempt at most", async () => {
    const key = crypto.randomUUID();
    const body = { updated_at: payout(RETRYABLE).updated_at };
    const first = await act("retry", RETRYABLE, OPERATOR, body, key);
    expect(first.resultCode).toBe(200);
    expect(await act("retry", RETRYABLE, OPERATOR, body, key)).toEqual(first);
    const rows = attempts(RETRYABLE);
    expect(rows.map((row) => [row.attempt_no, row.status])).toEqual([
      [1, "FAILED"],
      [2, "SUBMITTED"],
    ]);
    expect(rows.filter((row) => row.status !== "FAILED")).toHaveLength(1);
    expect(await act("retry", RETRYABLE)).toMatchObject({
      resultCode: 409,
      errorCode: "LIVE_ATTEMPT",
    });
    expect(getMockStore().audit_log.at(-1)).toMatchObject({ action: "PAYOUT_RETRIED" });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// `/payouts/approvals` (contract → Payout approval queue, PAY-03).

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);

const OPERATOR = "mercy.wambui";
const APPROVER = "joseph.mwangi";
const SECOND_APPROVER = "lucy.chebet";

/** Seeded subjects (seed-payouts.ts). */
const STAFF_PAYOUT = "0193a2c4-9b8a-7f6e-8d5c-4b3a29180f7e"; // SUPPLIER-2231, made by the operator
const SCREENING_OPEN = "0193a2f2-0f1a-7b2c-9d3e-4f5a6b7c8d90"; // MM-SUP-0101, PEP in review
const MERCHANT_PAYOUT = "0193a2f6-2b3c-7d4e-9f5a-6b7c8d9e0f12"; // made by Acme's ERP
const JOB_PAYOUT = "0193a2f8-3c4d-7e5f-8a6b-7c8d9e0f1a23"; // settlement job, no maker
const BATCH = "0193a2fa-4d5e-7f6a-9b7c-8d9e0f1a2b34"; // made by joseph.mwangi

type Item = Record<string, unknown> & {
  public_id: string;
  subject_type: string;
  can_decide: boolean;
  cannot_decide_reason: string | null;
  updated_at: string;
};
type Queue = { items: Item[]; totalItems: number; totals: { STAFF: number; MERCHANT: number } };

function get(query: Record<string, string | number> = {}, as = APPROVER) {
  return handleMockRequest({
    method: "GET",
    path: "/payouts/approvals",
    routeTemplate: "/payouts/approvals",
    query,
    correlationId: "approvals-test",
    token: tokenFor(as),
  });
}
const queue = async (query: Record<string, string | number> = {}, as = APPROVER) =>
  (await get(query, as)).data as Queue;
const item = async (publicId: string, as = APPROVER, queueName = "STAFF") =>
  (await queue({ queue: queueName, pageSize: 100 }, as)).items.find(
    (row) => row.public_id === publicId
  )!;

async function decide(
  type: "payout" | "batch",
  publicId: string,
  as: string,
  body: Record<string, unknown>,
  key: string = crypto.randomUUID()
) {
  const current = (await item(publicId, as)) ?? (await item(publicId, as, "MERCHANT")) ?? undefined;
  return handleMockRequest({
    method: "POST",
    path: `/payouts/approvals/${type}/${publicId}`,
    routeTemplate: "/payouts/approvals/:subjectType/:publicId",
    correlationId: "approvals-test",
    token: tokenFor(as),
    idempotencyKey: key,
    body: { updated_at: current?.updated_at, ...body },
  });
}

const payoutRow = (publicId: string) =>
  getMockStore().payout.find((row) => row.public_id === publicId)!;
const holdOf = (publicId: string) =>
  getMockStore().ledger_hold.find(
    (hold) => hold.hold_reference === `payout:${payoutRow(publicId).id}`
  );

beforeEach(() => resetMockStore());

describe("GET /payouts/approvals", () => {
  it("needs psp.payout.view, and lets read-only viewers see it (decided 2026-11-12)", async () => {
    expect((await get({}, "brian.otieno")).resultCode).toBe(403);
    expect((await get({}, "faith.njeri")).resultCode).toBe(200);
    expect((await get({}, OPERATOR)).resultCode).toBe(200);
  });

  it("puts staff- and job-made items in the staff queue, merchant-made ones in the merchant's", async () => {
    const staff = await queue({ pageSize: 100 });
    const ids = staff.items.map((row) => row.public_id);
    expect(ids).toEqual(expect.arrayContaining([STAFF_PAYOUT, JOB_PAYOUT, BATCH]));
    expect(ids).not.toContain(MERCHANT_PAYOUT);
    const merchant = await queue({ queue: "MERCHANT", pageSize: 100 });
    expect(merchant.items.map((row) => row.public_id)).toContain(MERCHANT_PAYOUT);
    expect(staff.totals).toEqual({ STAFF: staff.totalItems, MERCHANT: merchant.totalItems });
  });

  it("lists the oldest waiting first, and never a batch's payouts on their own", async () => {
    const items = (await queue({ pageSize: 100 })).items;
    const waiting = items.map((row) => String(row.waiting_since));
    expect(waiting).toEqual([...waiting].sort());
    const batchPayouts = getMockStore()
      .payout.filter((row) => row.payout_batch_id !== null && row.status === "PENDING_APPROVAL")
      .map((row) => row.public_id);
    expect(batchPayouts.length).toBeGreaterThan(0);
    for (const id of batchPayouts) expect(items.map((row) => row.public_id)).not.toContain(id);
  });

  it("shows a batch as its items' sums, with no single beneficiary", async () => {
    const batch = await item(BATCH);
    expect(batch).toMatchObject({ subject_type: "BATCH", item_count: 2, beneficiary: null });
    expect(BigInt(String(batch.total_debit))).toBe(
      BigInt(String(batch.amount)) + BigInt(String(batch.fee_amount))
    );
  });

  it("shows maker, beneficiary, screening and the merchant's debits today against its limit", async () => {
    const payout = await item(STAFF_PAYOUT);
    expect(payout).toMatchObject({
      subject_type: "PAYOUT",
      reference: "SUPPLIER-2231",
      maker: { type: "PLATFORM_STAFF", name: "Mercy Wambui" },
      beneficiary: expect.objectContaining({ destination_masked: "••••7731" }),
      screening_open: false,
    });
    const today = payout.merchant_today as Record<string, string>;
    expect(today.debited).toMatch(/^\d+$/);
    expect(today.daily_limit).toMatch(/^\d+$/);
    // Approving adds this item to today's debits, so it is counted even if made on another day.
    expect(BigInt(today.debited)).toBeGreaterThanOrEqual(BigInt(String(payout.total_debit)));
    expect((await item(JOB_PAYOUT)).maker).toBeNull();
    expect((await item(SCREENING_OPEN)).screening_open).toBe(true);
  });

  it("says who may decide: never the maker, never without the code, never the merchant's", async () => {
    expect(await item(BATCH, APPROVER)).toMatchObject({
      can_decide: false,
      cannot_decide_reason: "You made this batch",
    });
    expect((await item(BATCH, SECOND_APPROVER)).can_decide).toBe(true);
    expect((await item(STAFF_PAYOUT, OPERATOR)).can_decide).toBe(false);
    expect((await item(MERCHANT_PAYOUT, APPROVER, "MERCHANT")).can_decide).toBe(false);
  });
});

describe("POST /payouts/approvals/:subjectType/:publicId", () => {
  it("refuses without psp.payout.approve", async () => {
    const reply = await decide("payout", STAFF_PAYOUT, OPERATOR, { decision: "APPROVED" });
    expect(reply.resultCode).toBe(403);
  });

  it("refuses the maker (four eyes) and the merchant's own approvals", async () => {
    const own = await decide("batch", BATCH, APPROVER, { decision: "APPROVED" });
    expect(own).toMatchObject({ resultCode: 403, errorCode: "FOUR_EYES" });
    const merchant = await decide("payout", MERCHANT_PAYOUT, APPROVER, { decision: "APPROVED" });
    expect(merchant).toMatchObject({ resultCode: 403, errorCode: "MERCHANT_APPROVAL" });
  });

  it("needs a comment to reject", async () => {
    const reply = await decide("payout", STAFF_PAYOUT, APPROVER, {
      decision: "REJECTED",
      comment: " ",
    });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "COMMENT_REQUIRED" });
    expect(reply.errors?.[0]).toMatchObject({ field: "comment" });
  });

  it("won't approve while screening is open, but will reject (decided 2026-11-12)", async () => {
    const approve = await decide("payout", SCREENING_OPEN, APPROVER, { decision: "APPROVED" });
    expect(approve).toMatchObject({ resultCode: 409, errorCode: "SCREENING_OPEN" });
    const reject = await decide("payout", SCREENING_OPEN, APPROVER, {
      decision: "REJECTED",
      comment: "Supplier not on our list",
    });
    expect(reject.resultCode).toBe(200);
  });

  it("refuses a stale version", async () => {
    const reply = await decide("payout", STAFF_PAYOUT, APPROVER, {
      decision: "APPROVED",
      updated_at: "2026-01-01T00:00:00.000Z",
    });
    expect(reply).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
  });

  it("approves once: the payout moves on, the decision is recorded and audited", async () => {
    const reply = await decide("payout", STAFF_PAYOUT, APPROVER, { decision: "APPROVED" });
    expect(reply.resultCode).toBe(200);
    expect(payoutRow(STAFF_PAYOUT).status).toBe("APPROVED");
    const store = getMockStore();
    expect(
      store.payout_approval.filter((row) => row.payout_id === payoutRow(STAFF_PAYOUT).id)
    ).toEqual([
      expect.objectContaining({
        decision: "APPROVED",
        approver_principal_type: "PLATFORM_STAFF",
        maker_principal_id: 8,
      }),
    ]);
    expect(store.audit_log.at(-1)).toMatchObject({ action: "PAYOUT_APPROVED" });
    // The same person again (a new request, not a replay), then someone else.
    const again = await decide("payout", STAFF_PAYOUT, APPROVER, { decision: "APPROVED" });
    expect(again).toMatchObject({ resultCode: 409, errorCode: "ALREADY_DECIDED" });
    const late = await decide("payout", STAFF_PAYOUT, SECOND_APPROVER, { decision: "APPROVED" });
    expect(late).toMatchObject({ resultCode: 409, errorCode: "NOT_PENDING" });
  });

  it("replays a retried request instead of deciding twice", async () => {
    const request = {
      method: "POST" as const,
      path: `/payouts/approvals/payout/${STAFF_PAYOUT}`,
      routeTemplate: "/payouts/approvals/:subjectType/:publicId" as ApiRouteTemplate,
      correlationId: "approvals-test",
      token: tokenFor(APPROVER),
      idempotencyKey: crypto.randomUUID(),
      body: { decision: "APPROVED", updated_at: (await item(STAFF_PAYOUT)).updated_at },
    };
    const first = await handleMockRequest(request);
    const replay = await handleMockRequest(request);
    expect(first.resultCode).toBe(200);
    expect(replay).toEqual(first);
    expect(
      getMockStore().payout_approval.filter((row) => row.payout_id === payoutRow(STAFF_PAYOUT).id)
    ).toHaveLength(1);
  });

  it("rejects: the payout is cancelled and its hold released, with the comment kept", async () => {
    const reply = await decide("payout", STAFF_PAYOUT, APPROVER, {
      decision: "REJECTED",
      comment: "Invoice not received",
    });
    expect(reply.resultCode).toBe(200);
    expect(payoutRow(STAFF_PAYOUT).status).toBe("CANCELLED");
    expect(holdOf(STAFF_PAYOUT)).toMatchObject({ status: "RELEASED" });
    expect(getMockStore().payout_approval.at(-1)).toMatchObject({
      decision: "REJECTED",
      comment: "Invoice not received",
    });
  });

  it("decides a batch with its payouts", async () => {
    const store = getMockStore();
    const batch = store.payout_batch.find((row) => row.public_id === BATCH)!;
    const items = () => store.payout.filter((row) => row.payout_batch_id === batch.id);
    const approved = await decide("batch", BATCH, SECOND_APPROVER, { decision: "APPROVED" });
    expect(approved.resultCode).toBe(200);
    expect(batch.status).toBe("APPROVED");
    expect(items().every((row) => row.status === "APPROVED")).toBe(true);

    resetMockStore();
    const fresh = getMockStore();
    const rejected = await decide("batch", BATCH, SECOND_APPROVER, {
      decision: "REJECTED",
      comment: "Wrong week's casuals",
    });
    expect(rejected.resultCode).toBe(200);
    const again = fresh.payout_batch.find((row) => row.public_id === BATCH)!;
    expect(again.status).toBe("REJECTED");
    const payouts = fresh.payout.filter((row) => row.payout_batch_id === again.id);
    expect(payouts.every((row) => row.status === "CANCELLED")).toBe(true);
    for (const payout of payouts)
      expect(
        fresh.ledger_hold.find((hold) => hold.hold_reference === `payout:${payout.id}`)?.status
      ).toBe("RELEASED");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { decideApprovalAction, loadApprovalsPageAction } from "./approval-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

const STAFF_PAYOUT = "0193a2c4-9b8a-7f6e-8d5c-4b3a29180f7e";
const BATCH = "0193a2fa-4d5e-7f6a-9b7c-8d9e0f1a2b34";
const versionOf = (publicId: string) => {
  const store = getMockStore();
  return (
    store.payout.find((row) => row.public_id === publicId) ??
    store.payout_batch.find((row) => row.public_id === publicId)!
  ).updated_at;
};

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payout approval actions (PAY-03)", () => {
  it("load the queue for payout viewers only, and only a known queue", async () => {
    signInAs("brian.otieno");
    expect((await loadApprovalsPageAction({ queue: "STAFF" })).success).toBe(false);
    signInAs("faith.njeri");
    expect((await loadApprovalsPageAction({ queue: "OTHERS" as "STAFF" })).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
    const page = await loadApprovalsPageAction({ queue: "STAFF" });
    expect(page.success).toBe(true);
    expect(page.data!.items.length).toBeGreaterThan(0);
    expect(page.data!.items.every((row) => row.canDecide === false)).toBe(true);
  });

  it("refuse a decision without psp.payout.approve, before any API call", async () => {
    signInAs("mercy.wambui");
    const reply = await decideApprovalAction({
      subjectType: "payout",
      publicId: STAFF_PAYOUT,
      decision: "APPROVED",
      updatedAt: versionOf(STAFF_PAYOUT),
      idempotencyKey: crypto.randomUUID(),
    });
    expect(reply).toMatchObject({ success: false, resultCode: 403 });
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse a rejection without a comment, and malformed input, before any API call", async () => {
    signInAs("joseph.mwangi");
    const noComment = await decideApprovalAction({
      subjectType: "payout",
      publicId: STAFF_PAYOUT,
      decision: "REJECTED",
      comment: "  ",
      updatedAt: versionOf(STAFF_PAYOUT),
      idempotencyKey: crypto.randomUUID(),
    });
    expect(noComment).toMatchObject({
      success: false,
      fieldErrors: { comment: expect.any(String) },
    });
    for (const bad of [
      { subjectType: "invoice" },
      { decision: "MAYBE" },
      { idempotencyKey: undefined },
      { updatedAt: undefined },
    ]) {
      const reply = await decideApprovalAction({
        subjectType: "payout",
        publicId: STAFF_PAYOUT,
        decision: "APPROVED",
        updatedAt: versionOf(STAFF_PAYOUT),
        idempotencyKey: crypto.randomUUID(),
        ...bad,
      });
      expect(reply.success, JSON.stringify(bad)).toBe(false);
    }
    expect(sessionApi.calls).toBe(0);
  });

  it("pass the BFF's four-eyes refusal through with its code", async () => {
    signInAs("joseph.mwangi");
    const reply = await decideApprovalAction({
      subjectType: "batch",
      publicId: BATCH,
      decision: "APPROVED",
      updatedAt: versionOf(BATCH),
      idempotencyKey: crypto.randomUUID(),
    });
    expect(reply).toMatchObject({ success: false, resultCode: 403 });
    expect(reply.message).toContain("FOUR_EYES");
  });

  it("send the decision with its version and key: a second approver approves the batch", async () => {
    signInAs("lucy.chebet");
    const reply = await decideApprovalAction({
      subjectType: "batch",
      publicId: BATCH,
      decision: "APPROVED",
      updatedAt: versionOf(BATCH),
      idempotencyKey: crypto.randomUUID(),
    });
    expect(reply).toMatchObject({ success: true });
    expect(getMockStore().payout_batch.find((row) => row.public_id === BATCH)!.status).toBe(
      "APPROVED"
    );
  });
});

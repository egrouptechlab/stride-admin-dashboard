import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({ user: { id: 7 } })),
}));

const api = vi.hoisted(() => ({
  proposeRefund: vi.fn(),
  approveRefund: vi.fn(),
  rejectRefund: vi.fn(),
}));
vi.mock("./refunds-api", () => ({ ...api, refundsClient: () => ({}) }));

import { revalidatePath } from "next/cache";
import { approveRefundAction, proposeRefundAction, rejectRefundAction } from "./refund-actions";

const receiptId = "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11";
const refundId = "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11";
const done = (status: string) => ({
  ok: true as const,
  data: { refundId, status, amount: "1500", providerFee: "0", totalDebit: "1500" },
});

beforeEach(() => {
  can.codes = new Set();
  for (const fn of Object.values(api)) fn.mockReset().mockResolvedValue(done("PENDING_APPROVAL"));
  vi.mocked(revalidatePath).mockClear();
});

describe("ops refund actions", () => {
  it("refuses a proposal without the permission and calls nothing", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    const reply = await proposeRefundAction({ receiptId, amount: "1500", reason: "Paid twice" });
    expect(reply).toMatchObject({ resultCode: 403, message: "You can't propose refunds" });
    expect(api.proposeRefund).not.toHaveBeenCalled();
  });

  it("sends the session user as the actor and refreshes the queue and the payment", async () => {
    can.codes = new Set(["psp.refund.propose"]);
    const reply = await proposeRefundAction({ receiptId, amount: "1500", reason: " Paid twice " });
    expect(reply).toMatchObject({
      success: true,
      message: "Refund proposed. Another person in Finance must approve it.",
    });
    expect(api.proposeRefund).toHaveBeenCalledWith({}, 7, {
      receiptId,
      amount: "1500",
      reason: "Paid twice",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/finance/refunds");
    expect(revalidatePath).toHaveBeenCalledWith(`/collections/payments/${receiptId}`);
  });

  it("refuses an actor in the input", async () => {
    can.codes = new Set(["psp.refund.propose"]);
    const reply = await proposeRefundAction({
      receiptId,
      amount: "1500",
      reason: "x",
      actorId: 99,
    });
    expect(reply.resultCode).toBe(422);
    expect(api.proposeRefund).not.toHaveBeenCalled();
  });

  it("takes grouped whole amounts and refuses fractions before any call", async () => {
    can.codes = new Set(["psp.refund.propose"]);
    await proposeRefundAction({ receiptId, amount: "1,500", reason: "x" });
    expect(api.proposeRefund.mock.calls[0][2]).toMatchObject({ amount: "1500" });
    api.proposeRefund.mockClear();
    const reply = await proposeRefundAction({ receiptId, amount: "1,500.50", reason: "x" });
    expect(reply).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: "Whole amounts only, e.g. 1,500" },
    });
    expect(api.proposeRefund).not.toHaveBeenCalled();
  });

  it("needs a reason to reject", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    expect(await rejectRefundAction({ refundId, reason: "" })).toMatchObject({ resultCode: 422 });
    expect(api.rejectRefund).not.toHaveBeenCalled();
  });

  it("lets a proposer reject, and says so", async () => {
    can.codes = new Set(["psp.refund.propose"]);
    api.rejectRefund.mockResolvedValue(done("REJECTED"));
    expect(await rejectRefundAction({ refundId, reason: "Wrong payment" })).toMatchObject({
      success: true,
      message: "Refund rejected.",
    });
    expect(api.rejectRefund).toHaveBeenCalledWith({}, 7, refundId, "Wrong payment");
  });

  it("maps the proposer approving their own refund to plain words with the code", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    api.approveRefund.mockResolvedValue({
      ok: false,
      status: 403,
      code: "SAME_ACTOR",
      message: "no",
    });
    expect(await approveRefundAction({ refundId })).toMatchObject({
      resultCode: 403,
      message: "You proposed this refund; another person must approve it. (SAME_ACTOR)",
    });
  });

  it("tells a second approve that the refund was already decided", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    api.approveRefund.mockResolvedValue({
      ok: false,
      status: 409,
      code: "REFUND_NOT_PENDING",
      message: "not pending",
    });
    const reply = await approveRefundAction({ refundId });
    expect(reply.message).toMatch(/^This refund was already approved or rejected/);
  });

  it("says a held refund waits for the provider", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    api.approveRefund.mockResolvedValue(done("HELD"));
    expect((await approveRefundAction({ refundId })).message).toBe(
      "Refund sent. It completes when the provider confirms."
    );
  });

  it("approveRefusedSaysNothingWasTaken", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    api.approveRefund.mockResolvedValue(done("REFUSED"));
    const reply = await approveRefundAction({ refundId });
    expect(reply.message).toBe(
      "Payout wouldn't send this refund, so nothing was taken from the merchant."
    );
    expect(reply.success).toBe(false);
    expect(reply.resultCode).toBe(409);
  });

  it("approveFailedIsNotASuccess", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    api.approveRefund.mockResolvedValue(done("FAILED"));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      success: false,
      resultCode: 409,
      message: "Failed",
    });
  });

  it("approveHeldAndSucceededAreSuccesses", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    for (const status of ["HELD", "SUCCEEDED"]) {
      api.approveRefund.mockResolvedValue(done(status));
      expect((await approveRefundAction({ refundId })).success, status).toBe(true);
    }
  });

  it("answers an unexpected failure without crashing", async () => {
    can.codes = new Set(["psp.refund.approve"]);
    api.approveRefund.mockRejectedValue(new Error("boom"));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      resultCode: 500,
      message: "Could not save this change. Try again.",
    });
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({ user: { id: 7 } })),
}));

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { approveRefundAction, proposeRefundAction, rejectRefundAction } from "./refund-actions";

/*
 * Every action runs through the real finance-service client and transport against a fake fetch,
 * so Finance's own shapes (OpsRefundView, MerchantRefundResult with its nulls, the error
 * envelope) are what the schemas read. Amounts are JSON numbers, as Jackson writes BigDecimal.
 */

const receiptId = "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11";
const refundId = "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11";

/** OpsRefundView as Finance writes it: zoneless UTC `createdAt`, nullable deciders. */
const view = (fields: string) =>
  `{"refundId":"${refundId}","receiptId":"${receiptId}","organisationId":4,"amount":1500.00,` +
  `"reason":"Paid twice",${fields},"failureCode":null,"createdAt":"2026-12-08T08:00:00"}`;
const PENDING = view(
  `"status":"PENDING_APPROVAL","proposedBy":7,"approvedBy":null,"rejectedBy":null,"rejectionReason":null`
);
const REJECTED = view(
  `"status":"REJECTED","proposedBy":7,"approvedBy":null,"rejectedBy":7,"rejectionReason":"Wrong payment"`
);

/** MerchantRefundResult: the fee and total debit only while something is held. */
const result = (status: string, held: boolean) =>
  `{"refundId":"${refundId}","status":"${status}","amount":1500.00,` +
  (held
    ? `"providerFee":30.00,"totalDebit":1530.00,"failureCode":null}`
    : `"providerFee":null,"totalDebit":null,"failureCode":null}`);

const ok = (status: number, payload: string) =>
  new Response(`{"resultCode":${status},"success":true,"message":"OK","payload":${payload}}`, {
    status,
  });
const refused = (status: number, errorCode: string, message: string) =>
  new Response(JSON.stringify({ resultCode: status, success: false, errorCode, message }), {
    status,
  });

let fetchMock: ReturnType<typeof vi.fn>;
const answer = (response: Response | (() => Promise<Response>)) =>
  fetchMock.mockImplementation(typeof response === "function" ? response : async () => response);
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
  return {
    url: url.toString(),
    headers: init.headers as Record<string, string>,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  };
};

beforeEach(() => {
  can.codes = new Set();
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("FINANCE_SERVICE_OPS_TOKEN", "ops-token");
  fetchMock = vi.fn(async () => ok(200, PENDING));
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
  vi.mocked(revalidatePath).mockClear();
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("proposing a refund", () => {
  it("refuses a proposal without the permission and calls nothing", async () => {
    can.codes = new Set(["backoffice.refund.approve"]);
    const reply = await proposeRefundAction({ receiptId, amount: "1500", reason: "Paid twice" });
    expect(reply).toMatchObject({ resultCode: 403, message: "You can't propose refunds" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the session user as the actor, reads the view back and refreshes", async () => {
    can.codes = new Set(["backoffice.refund.propose"]);
    answer(ok(200, PENDING));
    const reply = await proposeRefundAction({ receiptId, amount: "1500", reason: " Paid twice " });
    expect(reply).toMatchObject({
      success: true,
      message: "Refund proposed. Another person in Finance must approve it.",
    });
    const call = sent();
    expect(call.url).toBe("https://finance.test/ops/refunds");
    expect(call.headers["X-User-Id"]).toBe("7");
    expect(call.body).toEqual({ receiptId, amount: "1500", reason: "Paid twice" });
    expect(revalidatePath).toHaveBeenCalledWith("/finance/refunds");
    expect(revalidatePath).toHaveBeenCalledWith(`/collections/payments/${receiptId}`);
  });

  it("refuses an actor in the input", async () => {
    can.codes = new Set(["backoffice.refund.propose"]);
    const reply = await proposeRefundAction({
      receiptId,
      amount: "1500",
      reason: "x",
      actorId: 99,
    });
    expect(reply.resultCode).toBe(422);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("takes grouped whole amounts and refuses fractions before any call", async () => {
    can.codes = new Set(["backoffice.refund.propose"]);
    await proposeRefundAction({ receiptId, amount: "1,500", reason: "x" });
    expect(sent().body).toMatchObject({ amount: "1500" });
    fetchMock.mockClear();
    const reply = await proposeRefundAction({ receiptId, amount: "1,500.50", reason: "x" });
    expect(reply).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: "Whole amounts only, e.g. 1,500" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aZeroAmountIsRefusedBeforeAnyCall", async () => {
    can.codes = new Set(["backoffice.refund.propose"]);
    for (const amount of ["0", "000"]) {
      expect(await proposeRefundAction({ receiptId, amount, reason: "x" })).toMatchObject({
        resultCode: 422,
        fieldErrors: { amount: "Enter an amount of at least 1" },
      });
    }
    expect(fetchMock).not.toHaveBeenCalled();
    expect(await proposeRefundAction({ receiptId, amount: "1", reason: "x" })).toMatchObject({
      success: true,
    });
  });

  it("carries Finance's refusal in plain words with its code", async () => {
    can.codes = new Set(["backoffice.refund.propose"]);
    answer(refused(409, "REFUND_EXCEEDS_REFUNDABLE", "amount exceeds refundable"));
    expect(
      await proposeRefundAction({ receiptId, amount: "5000", reason: "Paid twice" })
    ).toMatchObject({
      resultCode: 409,
      message: "This is more than the payment has left to refund. (REFUND_EXCEEDS_REFUNDABLE)",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("rejecting a refund", () => {
  it("needs a reason to reject", async () => {
    can.codes = new Set(["backoffice.refund.approve"]);
    expect(await rejectRefundAction({ refundId, reason: "" })).toMatchObject({ resultCode: 422 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejectWithoutAPermissionSaysYouCantDecide", async () => {
    can.codes = new Set(["backoffice.collection.view"]);
    expect(await rejectRefundAction({ refundId, reason: "Wrong payment" })).toMatchObject({
      resultCode: 403,
      message: "You can't decide refunds",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("lets a proposer reject, reading Finance's view back", async () => {
    can.codes = new Set(["backoffice.refund.propose"]);
    answer(ok(200, REJECTED));
    expect(await rejectRefundAction({ refundId, reason: "Wrong payment" })).toMatchObject({
      success: true,
      message: "Refund rejected.",
    });
    const call = sent();
    expect(call.url).toBe(`https://finance.test/ops/refunds/${refundId}/reject`);
    expect(call.headers["X-User-Id"]).toBe("7");
    expect(call.body).toEqual({ reason: "Wrong payment" });
  });
});

describe("approving a refund", () => {
  beforeEach(() => {
    can.codes = new Set(["backoffice.refund.approve"]);
  });

  it("maps the proposer approving their own refund to plain words with the code", async () => {
    answer(refused(403, "SAME_ACTOR", "no"));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      resultCode: 403,
      message: "You proposed this refund; another person must approve it. (SAME_ACTOR)",
    });
  });

  it("tells a second approve that the refund was already decided", async () => {
    answer(refused(409, "REFUND_NOT_PENDING", "not pending"));
    const reply = await approveRefundAction({ refundId });
    expect(reply.message).toMatch(/^This refund was already approved or rejected/);
  });

  it("approveSucceededIsASuccess", async () => {
    answer(ok(202, result("SUCCEEDED", true)));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      success: true,
      message: "Refunded",
    });
    expect(sent().url).toBe(`https://finance.test/ops/refunds/${refundId}/approve`);
  });

  it("approveHeldWaitsForTheProvider", async () => {
    answer(ok(202, result("HELD", true)));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      success: true,
      message: "Refund sent. It completes when the provider confirms.",
    });
  });

  it("approveRequestedIsASuccessThatWaits", async () => {
    answer(ok(202, result("REQUESTED", false)));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      success: true,
      message: "Refund requested. It completes when the provider confirms.",
    });
  });

  it("approveRefusedSaysNothingWasTaken", async () => {
    answer(ok(202, result("REFUSED", false)));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      success: false,
      resultCode: 409,
      message: "Payout wouldn't send this refund, so nothing was taken from the merchant.",
    });
  });

  it("approveFailedIsNotASuccess", async () => {
    answer(ok(202, result("FAILED", false)));
    expect(await approveRefundAction({ refundId })).toMatchObject({
      success: false,
      resultCode: 409,
      message: "Payout couldn't send this refund. Nothing was taken from the merchant.",
    });
  });

  it("aSignInRedirectIsNotSwallowed", async () => {
    vi.mocked(requireSession).mockImplementationOnce(async () => redirect("/login"));
    await expect(approveRefundAction({ refundId })).rejects.toMatchObject({
      digest: expect.stringMatching(/^NEXT_REDIRECT;.*;\/login;/),
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("aTimeoutSaysFinanceDidNotAnswer", async () => {
    answer(async () => {
      throw new DOMException("The operation timed out.", "TimeoutError");
    });
    const reply = await approveRefundAction({ refundId });
    expect(reply).toMatchObject({
      success: false,
      resultCode: 504,
      message: "Finance didn't answer. Refresh before trying again — it may have gone through.",
    });
    expect(console.error).toHaveBeenCalled();
  });

  it("aMissingOpsTokenIsAGenericFailure", async () => {
    vi.stubEnv("FINANCE_SERVICE_OPS_TOKEN", "");
    const reply = await approveRefundAction({ refundId });
    expect(reply).toMatchObject({
      success: false,
      resultCode: 502,
      message: "Could not save this change. Try again.",
    });
    expect(fetchMock).not.toHaveBeenCalled();
    // The detail is in the server log only.
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).toContain(
      "FINANCE_SERVICE_OPS_TOKEN"
    );
  });

  it("anUnreadableSuccessIsNeverASuccess", async () => {
    // A 202 whose payload doesn't match MerchantRefundResult: nothing on screen may say it worked,
    // and the log never carries the body (which may hold a payer's number).
    answer(ok(202, `{"refundId":"${refundId}","msisdn":"254712345678"}`));
    const reply = await approveRefundAction({ refundId });
    expect(reply).toMatchObject({
      success: false,
      resultCode: 502,
      message: "Could not save this change. Try again.",
    });
    expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain("254712345678");
  });
});

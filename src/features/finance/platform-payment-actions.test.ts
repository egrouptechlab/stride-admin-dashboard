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
import {
  approvePlatformPaymentAction,
  proposePlatformPaymentAction,
  rejectPlatformPaymentAction,
} from "./platform-payment-actions";

/*
 * Every action runs through the real finance-service client and transport against a fake fetch,
 * so Finance's own shapes (PlatformPaymentView, the 202 result with its nulls, the error envelope)
 * are what the schemas read. Amounts are JSON numbers, as Jackson writes BigDecimal.
 */

const paymentId = "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11";
const reference = "0b9e2f0e-6f54-4a0a-8a11-3c1c1f4b7d20";

const view = (status: string, extra = "") =>
  `{"paymentId":"${paymentId}","reference":"${reference}","payeeName":"Acme Ltd",` +
  `"destinationType":"MPESA","phoneNumber":"254712345678","bankCode":null,"bankAccountNumber":null,` +
  `"bankAccountName":null,"shortCode":null,"accountReference":null,"payoutAccountId":3,"payoutAccountIdentifier":"600111","amount":1500.00,"currency":"KES","narration":"Invoice 7",` +
  `"invoiceReference":null,"status":"${status}","proposedBy":7,"approvedBy":null,"rejectedBy":null,` +
  `"rejectionReason":null,"failureCode":null,"createdAt":"2026-12-08T08:00:00"${extra}}`;
const result = (status: string, held: boolean) =>
  `{"paymentId":"${paymentId}","status":"${status}","amount":1500.00,` +
  (held ? `"providerFee":30.00,"totalDebit":1530.00}` : `"providerFee":null,"totalDebit":null}`);

const ok = (status: number, payload: string) =>
  new Response(`{"resultCode":${status},"success":true,"message":"OK","payload":${payload}}`, {
    status,
  });
const refused = (status: number, errorCode: string, message: string) =>
  new Response(JSON.stringify({ resultCode: status, success: false, errorCode, message }), {
    status,
  });

let fetchMock: ReturnType<typeof vi.fn>;
const answer = (response: Response) => fetchMock.mockImplementation(async () => response);
const sent = () => {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
  return {
    url: url.toString(),
    headers: init.headers as Record<string, string>,
    body: init.body ? JSON.parse(String(init.body)) : undefined,
  };
};

const mpesa = {
  reference,
  payeeName: " Acme Ltd ",
  destinationType: "MPESA",
  phoneNumber: "254712345678",
  payoutAccountId: 3,
  payoutAccountIdentifier: "600111",
  amount: "1,500",
  currency: "KES",
  narration: " Invoice 7 ",
};
const bank = {
  ...mpesa,
  destinationType: "BANK",
  phoneNumber: undefined,
  bankCode: "01",
  bankAccountNumber: "0123456789",
  bankAccountName: "Acme Ltd",
};

beforeEach(() => {
  can.codes = new Set();
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("FINANCE_SERVICE_OPS_TOKEN", "ops-token");
  fetchMock = vi.fn(async () => ok(200, view("PENDING_APPROVAL")));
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

describe("proposing a platform payment", () => {
  beforeEach(() => {
    can.codes = new Set(["backoffice.platform.propose"]);
  });

  it("refuses a proposal without the permission and calls nothing", async () => {
    can.codes = new Set(["backoffice.platform.approve"]);
    expect(await proposePlatformPaymentAction(mpesa)).toMatchObject({
      resultCode: 403,
      message: "You can't propose platform payments",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("sends the session user as actor and Finance's body, the amount a number, then refreshes", async () => {
    expect(await proposePlatformPaymentAction(mpesa)).toMatchObject({
      success: true,
      message: "Platform payment proposed. Another person in Finance must approve it.",
    });
    const call = sent();
    expect(call.url).toBe("https://finance.test/ops/platform-payments");
    expect(call.headers["X-User-Id"]).toBe("7");
    expect(call.body).toEqual({
      reference,
      payeeName: "Acme Ltd",
      destinationType: "MPESA",
      phoneNumber: "254712345678",
      payoutAccountId: 3,
      payoutAccountIdentifier: "600111",
      amount: 1500,
      currency: "KES",
      narration: "Invoice 7",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/finance/platform-payments");
  });

  it("sends the bank fields and the invoice reference for a bank destination", async () => {
    await proposePlatformPaymentAction({ ...bank, invoiceReference: " INV-9 " });
    expect(sent().body).toMatchObject({
      destinationType: "BANK",
      bankCode: "01",
      bankAccountNumber: "0123456789",
      bankAccountName: "Acme Ltd",
      invoiceReference: "INV-9",
    });
    expect(sent().body.phoneNumber).toBeUndefined();
  });

  it("sends a paybill's number and account reference, and a till's number alone", async () => {
    await proposePlatformPaymentAction({
      ...mpesa,
      destinationType: "PAYBILL",
      phoneNumber: undefined,
      shortCode: "888880",
      accountReference: " ACC-77 ",
    });
    expect(sent().body).toMatchObject({
      destinationType: "PAYBILL",
      shortCode: "888880",
      accountReference: "ACC-77",
    });
    expect(sent().body.phoneNumber).toBeUndefined();

    fetchMock.mockClear();
    await proposePlatformPaymentAction({
      ...mpesa,
      reference: crypto.randomUUID(),
      destinationType: "TILL",
      phoneNumber: undefined,
      shortCode: "5123456",
    });
    expect(sent().body).toMatchObject({ destinationType: "TILL", shortCode: "5123456" });
    expect(sent().body.accountReference).toBeUndefined();
  });

  it("sends an I&M account's number and name with no bank code", async () => {
    await proposePlatformPaymentAction({
      ...bank,
      destinationType: "IM_ACCOUNT",
      bankCode: undefined,
    });
    expect(sent().body).toMatchObject({
      destinationType: "IM_ACCOUNT",
      bankAccountNumber: "0123456789",
      bankAccountName: "Acme Ltd",
    });
    expect(sent().body.bankCode).toBeUndefined();
  });

  it("refuses a paybill without its account reference before any call", async () => {
    expect(
      await proposePlatformPaymentAction({
        ...mpesa,
        destinationType: "PAYBILL",
        phoneNumber: undefined,
        shortCode: "888880",
      })
    ).toMatchObject({ resultCode: 422, fieldErrors: { accountReference: "Required" } });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses an actor in the input", async () => {
    expect(await proposePlatformPaymentAction({ ...mpesa, actorId: 99 })).toMatchObject({
      resultCode: 422,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("offers KES only", async () => {
    expect(await proposePlatformPaymentAction({ ...mpesa, currency: "USD" })).toMatchObject({
      resultCode: 422,
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses fractions and zero before any call", async () => {
    expect(await proposePlatformPaymentAction({ ...mpesa, amount: "1,500.50" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: "Whole amounts only, e.g. 1,500" },
    });
    expect(await proposePlatformPaymentAction({ ...mpesa, amount: "0" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: "Enter an amount of at least 1" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a badly formed phone number or a bank missing its fields, naming the field", async () => {
    expect(
      await proposePlatformPaymentAction({ ...mpesa, phoneNumber: "0712345678" })
    ).toMatchObject({ resultCode: 422, fieldErrors: { phoneNumber: expect.any(String) } });
    expect(await proposePlatformPaymentAction({ ...bank, bankAccountNumber: "" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { bankAccountNumber: "Required" },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a Bank payment to I&M's own code, steering to I&M account instead", async () => {
    expect(await proposePlatformPaymentAction({ ...bank, bankCode: "57" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { bankCode: expect.stringContaining("I&M account") },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a Bank payment at or above PesaLink's 1,000,000 ceiling before any call", async () => {
    expect(await proposePlatformPaymentAction({ ...bank, amount: "1,000,000" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: expect.any(String) },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("has no PesaLink ceiling on an I&M account payment", async () => {
    await proposePlatformPaymentAction({
      ...bank,
      destinationType: "IM_ACCOUNT",
      bankCode: undefined,
      amount: "5,000,000",
    });
    expect(sent().body).toMatchObject({ destinationType: "IM_ACCOUNT", amount: 5000000 });
  });

  it("truncates a bank narration at 50 characters, so the invoice reference is capped there too", async () => {
    expect(
      await proposePlatformPaymentAction({ ...mpesa, invoiceReference: "x".repeat(51) })
    ).toMatchObject({ resultCode: 422 });
    await proposePlatformPaymentAction({ ...mpesa, invoiceReference: "x".repeat(50) });
    expect(sent().body).toMatchObject({ invoiceReference: "x".repeat(50) });
  });

  it("holds the length limits", async () => {
    for (const change of [
      { narration: "x".repeat(201) },
      { narration: "  " },
      { payeeName: "x".repeat(101) },
      { invoiceReference: "x".repeat(101) },
      { reference: "x".repeat(151) },
    ])
      expect(await proposePlatformPaymentAction({ ...mpesa, ...change })).toMatchObject({
        resultCode: 422,
      });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("carries Finance's refusal in plain words with its code", async () => {
    answer(refused(409, "CONFLICTING_REPLAY", "different content"));
    expect(await proposePlatformPaymentAction(mpesa)).toMatchObject({
      resultCode: 409,
      message:
        "A different payment was already proposed with this reference. Close this and start again. (CONFLICTING_REPLAY)",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("rejecting a platform payment", () => {
  it("needs a reason of 3 to 200 characters", async () => {
    can.codes = new Set(["backoffice.platform.approve"]);
    for (const reason of ["", "ab", "x".repeat(201)])
      expect(await rejectPlatformPaymentAction({ paymentId, reason })).toMatchObject({
        resultCode: 422,
      });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses someone with neither permission", async () => {
    can.codes = new Set(["backoffice.ledger.view"]);
    expect(
      await rejectPlatformPaymentAction({ paymentId, reason: "Wrong platform" })
    ).toMatchObject({
      resultCode: 403,
      message: "You can't decide platform payments",
    });
  });

  it("lets a proposer reject, naming them as the actor", async () => {
    can.codes = new Set(["backoffice.platform.propose"]);
    answer(ok(200, view("REJECTED")));
    expect(
      await rejectPlatformPaymentAction({ paymentId, reason: "Wrong platform" })
    ).toMatchObject({
      success: true,
      message: "Platform payment rejected.",
    });
    const call = sent();
    expect(call.url).toBe(`https://finance.test/ops/platform-payments/${paymentId}/reject`);
    expect(call.headers["X-User-Id"]).toBe("7");
    expect(call.body).toEqual({ reason: "Wrong platform" });
    expect(revalidatePath).toHaveBeenCalledWith("/finance/platform-payments");
  });
});

describe("approving a platform payment", () => {
  beforeEach(() => {
    can.codes = new Set(["backoffice.platform.approve"]);
  });

  it("is for approvers only", async () => {
    can.codes = new Set(["backoffice.platform.propose"]);
    expect(await approvePlatformPaymentAction({ paymentId })).toMatchObject({
      resultCode: 403,
      message: "Only Finance approves platform payments",
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    ["SAME_ACTOR", 403, "You proposed this payment; another person must approve it."],
    ["PLATFORM_PAYMENT_NOT_PENDING", 409, "This payment was already approved or rejected."],
    ["INSUFFICIENT_FLOAT", 409, "The payout float doesn't have enough free"],
    ["INSUFFICIENT_PLATFORM_FUNDS", 409, "Stride's own money doesn't cover this."],
    ["QUOTE_REFUSED", 409, "The provider wouldn't quote this payment."],
    ["PAYOUT_UNAVAILABLE", 503, "Payout didn't answer."],
  ])("maps %s to plain words with the code", async (code, status, words) => {
    answer(refused(status, code, "raw"));
    const reply = await approvePlatformPaymentAction({ paymentId });
    expect(reply.resultCode).toBe(status);
    expect(reply.message).toContain(words);
    expect(reply.message).toContain(`(${code})`);
  });

  it("answers a held payment as sent, waiting for the provider, posting to the right route", async () => {
    answer(ok(202, result("HELD", true)));
    expect(await approvePlatformPaymentAction({ paymentId })).toMatchObject({
      success: true,
      message: "Payment sent. It completes when the provider confirms.",
    });
    expect(sent().url).toBe(`https://finance.test/ops/platform-payments/${paymentId}/approve`);
    expect(sent().headers["X-User-Id"]).toBe("7");
    expect(revalidatePath).toHaveBeenCalledWith("/finance/platform-payments");
  });

  it("treats requested and succeeded as successes", async () => {
    answer(ok(202, result("REQUESTED", false)));
    expect(await approvePlatformPaymentAction({ paymentId })).toMatchObject({
      success: true,
      message: "Payment requested. It completes when the provider confirms.",
    });
    answer(ok(202, result("SUCCEEDED", true)));
    expect(await approvePlatformPaymentAction({ paymentId })).toMatchObject({
      success: true,
      message: "Paid",
    });
  });

  it.each([
    ["REFUSED", "Payout wouldn't send this payment, so nothing was taken from the float."],
    ["FAILED", "Payout couldn't send this payment. Nothing was taken from the float."],
  ])("answers %s as a conflict, not a success", async (status, message) => {
    answer(ok(202, result(status, false)));
    expect(await approvePlatformPaymentAction({ paymentId })).toMatchObject({
      success: false,
      resultCode: 409,
      message,
    });
  });
});

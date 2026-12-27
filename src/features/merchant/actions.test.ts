import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({
    grants: [...can.codes].map((permissionCode) => ({ permissionCode })),
  })),
}));

const submit = vi.hoisted(() => ({ fn: vi.fn() }));
const search = vi.hoisted(() => ({ fn: vi.fn() }));
const activity = vi.hoisted(() => ({ fn: vi.fn() }));
const push = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("./api", () => ({
  submitMerchantPayout: submit.fn,
  searchMerchantCollectionsByPhone: search.fn,
  getMerchantActivity: activity.fn,
  requestMerchantCollectionPush: push.fn,
}));

import { revalidatePath } from "next/cache";
import {
  initiateMerchantPayoutAction,
  loadMerchantActivityAction,
  requestMerchantCollectionPushAction,
  searchMerchantCollectionsAction,
} from "./actions";

const mtx = "0b9e2f0e-6f54-4a0a-8a11-3c1c1f4b7d20";

const mpesa = {
  merchantTransactionId: mtx,
  serviceCode: "PAYOUTS",
  reference: "Weekly supplier payout",
  recipientName: "Jane Doe",
  destinationType: "MPESA",
  phoneNumber: "254712345678",
  payoutAccountIdentifier: "600111",
  amount: "1,500",
  currency: "KES",
};
const bank = {
  ...mpesa,
  destinationType: "BANK",
  phoneNumber: undefined,
  bankCode: "01",
  bankAccountNumber: "0123456789",
};

beforeEach(() => {
  can.codes = new Set(["merchant.payout.create"]);
  submit.fn.mockResolvedValue({
    ok: true,
    data: { payoutId: "7d0c", merchantTransactionId: mtx, status: "SUBMITTED" },
  });
  push.fn.mockResolvedValue({
    ok: true,
    data: { publicId: "pr-1", status: "PENDING", amount: "100", customerCharges: "0", customerAmount: "100", referenceCode: "REF1" },
  });
  vi.mocked(revalidatePath).mockClear();
});

afterEach(() => vi.restoreAllMocks());

describe("initiating a merchant payout", () => {
  it("refuses without merchantPayoutCreate and calls nothing", async () => {
    can.codes = new Set();
    expect(await initiateMerchantPayoutAction(mpesa)).toMatchObject({
      resultCode: 403,
      message: "You can't initiate payouts",
    });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("maps an M-Pesa destination to method mpesa and refreshes on success", async () => {
    const reply = await initiateMerchantPayoutAction(mpesa);
    expect(reply).toMatchObject({ success: true, message: "Payout submitted." });
    expect(submit.fn).toHaveBeenCalledWith({
      merchantTransactionId: mtx,
      serviceCode: "PAYOUTS",
      reference: "Weekly supplier payout",
      recipientName: "Jane Doe",
      method: "mpesa",
      recipientIdentifier: "254712345678",
      payoutAccountIdentifier: "600111",
      amount: 1500,
      currency: "KES",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/merchant/payouts");
  });

  it("reports a SUCCESS status as sent, not just submitted", async () => {
    submit.fn.mockResolvedValue({
      ok: true,
      data: { payoutId: "7d0c", merchantTransactionId: mtx, status: "SUCCESS" },
    });
    expect(await initiateMerchantPayoutAction(mpesa)).toMatchObject({ message: "Payout sent." });
  });

  it("maps a bank destination to method pesalink with its bank fields", async () => {
    await initiateMerchantPayoutAction(bank);
    expect(submit.fn).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "pesalink",
        bankCode: "01",
        recipientIdentifier: "0123456789",
        recipientName: "Jane Doe",
      })
    );
  });

  it("maps a paybill's shortcode and account reference, and a till's shortcode alone", async () => {
    await initiateMerchantPayoutAction({
      ...mpesa,
      destinationType: "PAYBILL",
      phoneNumber: undefined,
      shortCode: "888880",
      accountReference: " ACC-77 ",
    });
    expect(submit.fn).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "mpesa_paybill",
        recipientIdentifier: "888880",
        accountReference: "ACC-77",
      })
    );

    submit.fn.mockClear();
    await initiateMerchantPayoutAction({
      ...mpesa,
      merchantTransactionId: crypto.randomUUID(),
      destinationType: "TILL",
      phoneNumber: undefined,
      shortCode: "5123456",
    });
    expect(submit.fn).toHaveBeenCalledWith(
      expect.objectContaining({ method: "mpesa_till", recipientIdentifier: "5123456" })
    );
    expect(submit.fn.mock.calls[0][0]).not.toHaveProperty("accountReference");
  });

  it("maps an I&M account's number and name to method im_account, with no bank code", async () => {
    await initiateMerchantPayoutAction({
      ...bank,
      destinationType: "IM_ACCOUNT",
      bankCode: undefined,
    });
    expect(submit.fn).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "im_account",
        recipientIdentifier: "0123456789",
        recipientName: "Jane Doe",
      })
    );
    expect(submit.fn.mock.calls[0][0]).not.toHaveProperty("bankCode");
  });

  it("refuses a paybill without its account reference before any call", async () => {
    expect(
      await initiateMerchantPayoutAction({
        ...mpesa,
        destinationType: "PAYBILL",
        phoneNumber: undefined,
        shortCode: "888880",
      })
    ).toMatchObject({ resultCode: 422, fieldErrors: { accountReference: "Required" } });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("refuses fractions and zero before any call", async () => {
    expect(await initiateMerchantPayoutAction({ ...mpesa, amount: "1,500.50" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: "Whole amounts only, e.g. 1,500" },
    });
    expect(await initiateMerchantPayoutAction({ ...mpesa, amount: "0" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: "Enter an amount of at least 1" },
    });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("refuses a badly formed phone number, naming the field", async () => {
    expect(
      await initiateMerchantPayoutAction({ ...mpesa, phoneNumber: "0712345678" })
    ).toMatchObject({ resultCode: 422, fieldErrors: { phoneNumber: expect.any(String) } });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("refuses a Bank payment at or above PesaLink's 1,000,000 ceiling before any call", async () => {
    expect(await initiateMerchantPayoutAction({ ...bank, amount: "1,000,000" })).toMatchObject({
      resultCode: 422,
      fieldErrors: { amount: expect.any(String) },
    });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("holds the length limits", async () => {
    for (const change of [
      { reference: "x".repeat(151) },
      { payoutAccountIdentifier: "x".repeat(41) },
      { recipientName: "x".repeat(101) },
    ])
      expect(await initiateMerchantPayoutAction({ ...mpesa, ...change })).toMatchObject({
        resultCode: 422,
      });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("refuses a blank receiver name, whatever the destination type", async () => {
    expect(
      await initiateMerchantPayoutAction({ ...mpesa, recipientName: "  " })
    ).toMatchObject({ resultCode: 422 });
    expect(submit.fn).not.toHaveBeenCalled();
  });

  it("carries Finance's refusal in plain words with its code", async () => {
    submit.fn.mockResolvedValue({
      ok: false,
      status: 409,
      code: "CONFLICTING_REPLAY",
      message: "different content",
    });
    expect(await initiateMerchantPayoutAction(mpesa)).toMatchObject({
      resultCode: 409,
      message: "different content (CONFLICTING_REPLAY)",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

const pushInput = {
  merchantTransactionId: mtx,
  msisdn: "254712345678",
  serviceCode: "MOBILE_MONEY",
  amount: "1,500",
};

describe("requesting a merchant collection push", () => {
  it("refuses without merchantPayoutCreate and calls nothing", async () => {
    can.codes = new Set();
    expect(await requestMerchantCollectionPushAction(pushInput)).toMatchObject({
      resultCode: 403,
      message: "You can't request a payment push",
    });
    expect(push.fn).not.toHaveBeenCalled();
  });

  it("sends the push with a whole amount, STK_PUSH and KES, and refreshes on success", async () => {
    const reply = await requestMerchantCollectionPushAction(pushInput);
    expect(reply).toMatchObject({ success: true, message: "Push sent." });
    expect(push.fn).toHaveBeenCalledWith({
      merchantTransactionId: mtx,
      serviceCode: "MOBILE_MONEY",
      msisdn: "254712345678",
      amount: 1500,
      currency: "KES",
      paymentMode: "STK_PUSH",
    });
    expect(revalidatePath).toHaveBeenCalledWith("/merchant/collections");
  });

  it("carries the optional shortcode and description through when given", async () => {
    await requestMerchantCollectionPushAction({
      ...pushInput,
      shortcode: "123456",
      description: "December rent",
    });
    expect(push.fn).toHaveBeenCalledWith({
      merchantTransactionId: mtx,
      serviceCode: "MOBILE_MONEY",
      msisdn: "254712345678",
      amount: 1500,
      currency: "KES",
      paymentMode: "STK_PUSH",
      shortcode: "123456",
      description: "December rent",
    });
  });

  it("refuses a malformed amount before calling the service", async () => {
    expect(
      await requestMerchantCollectionPushAction({ ...pushInput, amount: "not a number" })
    ).toMatchObject({ resultCode: 422 });
    expect(push.fn).not.toHaveBeenCalled();
  });

  it("refuses an unrecognised field such as a merchant bill reference, never generated client-side", async () => {
    expect(
      await requestMerchantCollectionPushAction({ ...pushInput, merchantBillRef: "INV-1" })
    ).toMatchObject({ resultCode: 422 });
    expect(push.fn).not.toHaveBeenCalled();
  });

  it("refuses a malformed shortcode before calling the service", async () => {
    expect(
      await requestMerchantCollectionPushAction({ ...pushInput, shortcode: "not-valid!" })
    ).toMatchObject({ resultCode: 422 });
    expect(push.fn).not.toHaveBeenCalled();
  });

  it("refuses a badly formed phone number before calling the service", async () => {
    expect(
      await requestMerchantCollectionPushAction({ ...pushInput, msisdn: "call me maybe" })
    ).toMatchObject({ resultCode: 422 });
    expect(push.fn).not.toHaveBeenCalled();
  });

  it("carries Collection's refusal in plain words with its code", async () => {
    push.fn.mockResolvedValue({
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "msisdn is required",
    });
    expect(await requestMerchantCollectionPushAction(pushInput)).toMatchObject({
      resultCode: 422,
      message: "msisdn is required (VALIDATION_FAILED)",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("searching merchant collections by phone", () => {
  beforeEach(() => {
    can.codes = new Set(["merchant.collection.view"]);
    search.fn.mockResolvedValue({ ok: true, data: { records: [], totalRecords: 0 } });
  });

  it("refuses without merchantCollectionView and calls nothing", async () => {
    can.codes = new Set();
    const result = await searchMerchantCollectionsAction({
      msisdn: "254712345678",
      status: "",
      providerTransactionId: "",
      page: 1,
      size: 10,
    });
    expect(result).toMatchObject({ ok: false, error: { status: 403 } });
    expect(search.fn).not.toHaveBeenCalled();
  });

  it("passes the phone number and filters through, 1-based page as given", async () => {
    await searchMerchantCollectionsAction({
      msisdn: "254712345678",
      status: "ALLOCATED",
      providerTransactionId: "ptx-1",
      page: 2,
      size: 25,
    });
    expect(search.fn).toHaveBeenCalledWith("254712345678", {
      status: "ALLOCATED",
      providerTransactionId: "ptx-1",
      page: 2,
      size: 25,
    });
  });

  it("refuses a badly formed phone number before any call", async () => {
    const result = await searchMerchantCollectionsAction({
      msisdn: "not a phone number!",
      status: "",
      providerTransactionId: "",
      page: 1,
      size: 10,
    });
    expect(result).toMatchObject({ ok: false, error: { status: 422 } });
    expect(search.fn).not.toHaveBeenCalled();
  });

  it("refuses a status this caller's receipts can never hold", async () => {
    const result = await searchMerchantCollectionsAction({
      msisdn: "254712345678",
      status: "SUSPENSE",
      providerTransactionId: "",
      page: 1,
      size: 10,
    });
    expect(result).toMatchObject({ ok: false, error: { status: 422 } });
    expect(search.fn).not.toHaveBeenCalled();
  });
});

describe("loading the Overview tab's period activity", () => {
  const data = {
    preset: "7",
    period: { fromDay: "2026-11-18", toDay: "2026-11-24" },
    previous: { fromDay: "2026-11-11", toDay: "2026-11-17" },
    generatedAt: "2026-11-24T10:00:00.000Z",
    payouts: { ok: true, data: { count: 1, previousCount: 2, amounts: [], coverage: [1, 1] } },
    collections: { ok: true, data: { count: 1, previousCount: 2, amounts: [], coverage: [1, 1] } },
    payoutsByStatus: { ok: true, data: [] },
    collectionsByStatus: { ok: true, data: [] },
  };

  beforeEach(() => {
    can.codes = new Set(["merchant.dashboard.view"]);
    activity.fn.mockResolvedValue(data);
  });

  it("refuses without merchantDashboardView and calls nothing", async () => {
    can.codes = new Set();
    const reply = await loadMerchantActivityAction({ preset: "7" });
    expect(reply).toEqual({ success: false, message: "You can't view this workspace" });
    expect(activity.fn).not.toHaveBeenCalled();
  });

  it("rejects an unknown preset before any call", async () => {
    const reply = await loadMerchantActivityAction({ preset: "45" });
    expect(reply).toEqual({ success: false, message: "Choose a period" });
    expect(activity.fn).not.toHaveBeenCalled();
  });

  it("loads a known preset", async () => {
    const reply = await loadMerchantActivityAction({ preset: "7" });
    expect(reply).toEqual({ success: true, data });
    expect(activity.fn).toHaveBeenCalledWith({ preset: "7" });
  });

  it("loads a valid custom range", async () => {
    const reply = await loadMerchantActivityAction({
      preset: "custom",
      fromDay: "2026-11-01",
      toDay: "2026-11-10",
    });
    expect(reply).toEqual({ success: true, data });
    expect(activity.fn).toHaveBeenCalledWith({
      preset: "custom",
      fromDay: "2026-11-01",
      toDay: "2026-11-10",
    });
  });

  it("rejects a custom range with the end before the start, without calling the service", async () => {
    const reply = await loadMerchantActivityAction({
      preset: "custom",
      fromDay: "2026-11-10",
      toDay: "2026-11-01",
    });
    expect(reply).toMatchObject({ success: false });
    expect(activity.fn).not.toHaveBeenCalled();
  });

  it("turns a thrown error into a plain message", async () => {
    activity.fn.mockRejectedValue(new Error("boom"));
    const reply = await loadMerchantActivityAction({ preset: "7" });
    expect(reply).toEqual({
      success: false,
      message: "Could not load the activity. Try again.",
    });
  });
});

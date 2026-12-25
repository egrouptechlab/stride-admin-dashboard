import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
}));

const submit = vi.hoisted(() => ({ fn: vi.fn() }));
vi.mock("./api", () => ({ submitMerchantPayout: submit.fn }));

import { revalidatePath } from "next/cache";
import { initiateMerchantPayoutAction } from "./actions";

const mtx = "0b9e2f0e-6f54-4a0a-8a11-3c1c1f4b7d20";

const mpesa = {
  merchantTransactionId: mtx,
  reference: "Weekly supplier payout",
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
  bankAccountName: "Jane Doe",
};

beforeEach(() => {
  can.codes = new Set(["merchant.payout.create"]);
  submit.fn.mockResolvedValue({
    ok: true,
    data: { payoutId: "7d0c", merchantTransactionId: mtx, status: "SUBMITTED" },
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
      reference: "Weekly supplier payout",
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
    ])
      expect(await initiateMerchantPayoutAction({ ...mpesa, ...change })).toMatchObject({
        resultCode: 422,
      });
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

import { describe, expect, it } from "vitest";
import {
  PLATFORM_PAYMENT_STATUSES,
  destinationLines,
  destinationText,
  destinationsFor,
  platformDecision,
  platformFloatOptions,
  platformRefusalMessage,
  providerLabel,
  proposalAvailability,
  validateDestination,
  type PlatformPayment,
} from "./platform-payments";
import { REFUND_STATUS_LABELS } from "./refunds";
import { PLATFORM_STATUS_LABELS } from "./platform-payments";

const base: PlatformPayment = {
  paymentId: "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11",
  reference: "r",
  payeeName: "Acme Ltd",
  destinationType: "MPESA",
  phoneNumber: "254712345678",
  bankCode: null,
  bankAccountNumber: null,
  bankAccountName: null,
  shortCode: null,
  accountReference: null,
  payoutAccountId: 3,
  payoutAccountIdentifier: "600111",
  amount: "1500.00",
  currency: "KES",
  narration: "Invoice 7",
  invoiceReference: null,
  status: "PENDING_APPROVAL",
  proposedBy: 7,
  approvedBy: null,
  rejectedBy: null,
  rejectionReason: null,
  failureCode: null,
  createdAt: "2026-12-08T08:00:00",
};
const bank: PlatformPayment = {
  ...base,
  destinationType: "BANK",
  phoneNumber: null,
  bankCode: "01",
  bankAccountNumber: "0123456789",
  bankAccountName: "Acme Ltd",
};

const paybill: PlatformPayment = {
  ...base,
  destinationType: "PAYBILL",
  phoneNumber: null,
  shortCode: "888880",
  accountReference: "ACC-77",
};
const imAccount: PlatformPayment = {
  ...base,
  destinationType: "IM_ACCOUNT",
  phoneNumber: null,
  bankAccountNumber: "0100200300",
  bankAccountName: "Acme Ltd",
};
const till: PlatformPayment = {
  ...base,
  destinationType: "TILL",
  phoneNumber: null,
  shortCode: "5123456",
};

describe("platform payment wording", () => {
  it("lists every status, sharing refund words where they match", () => {
    expect(PLATFORM_PAYMENT_STATUSES).toEqual([
      "PENDING_APPROVAL",
      "REJECTED",
      "REQUESTED",
      "REFUSED",
      "HELD",
      "SUCCEEDED",
      "FAILED",
    ]);
    for (const status of PLATFORM_PAYMENT_STATUSES)
      expect(PLATFORM_STATUS_LABELS[status]).toBeTruthy();
    expect(PLATFORM_STATUS_LABELS.PENDING_APPROVAL).toBe(REFUND_STATUS_LABELS.PENDING_APPROVAL);
    expect(PLATFORM_STATUS_LABELS.REJECTED).toBe(REFUND_STATUS_LABELS.REJECTED);
    expect(PLATFORM_STATUS_LABELS.SUCCEEDED).toBe("Paid");
  });

  it.each([
    ["SAME_ACTOR", "You proposed this payment; another person must approve it."],
    [
      "PLATFORM_PAYMENT_NOT_PENDING",
      "This payment was already approved or rejected. Refresh to see it.",
    ],
    [
      "CONFLICTING_REPLAY",
      "A different payment was already proposed with this reference. Close this and start again.",
    ],
    [
      "INSUFFICIENT_FLOAT",
      "The payout float doesn't have enough free to cover this payment and the provider's fee.",
    ],
    ["INSUFFICIENT_PLATFORM_FUNDS", "Stride's own money doesn't cover this."],
    ["QUOTE_REFUSED", "The provider wouldn't quote this payment."],
    ["PAYOUT_UNAVAILABLE", "Payout didn't answer. Try again shortly."],
    ["ACTOR_REQUIRED", "Finance didn't receive who you are."],
  ])("explains %s in words followed by its code", (code, words) => {
    expect(platformRefusalMessage(code, "raw")).toBe(`${words} (${code})`);
  });

  it("keeps the service's message for an unknown code, and for none", () => {
    expect(platformRefusalMessage("WEIRD", "Raw words")).toBe("Raw words (WEIRD)");
    expect(platformRefusalMessage(undefined, "Raw words")).toBe("Raw words");
  });
});

describe("destinations", () => {
  it("shows the whole destination with its kind, unmasked", () => {
    expect(destinationText(base)).toBe("M-Pesa 254712345678");
    expect(destinationText(bank)).toBe("Bank 01 · 0123456789");
  });

  it("shows the full destination for the approval", () => {
    expect(destinationLines(base)).toEqual([["M-Pesa number", "254712345678"]]);
    expect(destinationLines(bank)).toEqual([
      ["Bank code", "01"],
      ["Account number", "0123456789"],
      ["Account name", "Acme Ltd"],
    ]);
  });

  it("shows a paybill's number with its account reference, and a till's number", () => {
    expect(destinationText(paybill)).toBe("Paybill 888880 · ACC-77");
    expect(destinationText(till)).toBe("Till 5123456");
    expect(destinationLines(paybill)).toEqual([
      ["Paybill number", "888880"],
      ["Account reference", "ACC-77"],
    ]);
    expect(destinationLines(till)).toEqual([["Till number", "5123456"]]);
  });

  it("shows an I&M account's full number, and its number and name for the approval", () => {
    expect(destinationText(imAccount)).toBe("I&M 0100200300");
    expect(destinationLines(imAccount)).toEqual([
      ["I&M account number", "0100200300"],
      ["Account name", "Acme Ltd"],
    ]);
  });

  it("names a source's provider", () => {
    expect(providerLabel("SAF_KE")).toBe("Safaricom");
    expect(providerLabel("IM_KE")).toBe("I&M Bank");
  });

  it("needs an I&M account's number and name", () => {
    expect(
      validateDestination({
        type: "IM_ACCOUNT",
        bankAccountNumber: "0100200300",
        bankAccountName: "A",
      })
    ).toEqual({ ok: true });
    expect(
      validateDestination({ type: "IM_ACCOUNT", bankAccountNumber: "", bankAccountName: "A" })
    ).toMatchObject({ ok: false, fieldErrors: { bankAccountNumber: "Required" } });
  });

  it("needs a numeric till number, and a paybill's too with an account reference of at most 40", () => {
    expect(validateDestination({ type: "TILL", shortCode: "5123456" })).toEqual({ ok: true });
    expect(validateDestination({ type: "TILL", shortCode: "51 234" }).ok).toBe(false);
    expect(validateDestination({ type: "TILL", shortCode: "123" }).ok).toBe(false);
    expect(
      validateDestination({ type: "PAYBILL", shortCode: "888880", accountReference: "ACC-77" })
    ).toEqual({ ok: true });
    expect(
      validateDestination({ type: "PAYBILL", shortCode: "888880", accountReference: " " })
    ).toMatchObject({ ok: false, fieldErrors: { accountReference: "Required" } });
    expect(
      validateDestination({
        type: "PAYBILL",
        shortCode: "888880",
        accountReference: "x".repeat(41),
      })
    ).toMatchObject({ ok: false, fieldErrors: { accountReference: "At most 40 characters" } });
  });

  it("checks an M-Pesa number as 2547XXXXXXXX or 2541XXXXXXXX", () => {
    const ok = validateDestination({ type: "MPESA", phoneNumber: "254712345678" });
    expect(ok).toEqual({ ok: true });
    expect(validateDestination({ type: "MPESA", phoneNumber: "0712345678" }).ok).toBe(false);
    expect(validateDestination({ type: "MPESA", phoneNumber: "254212345678" }).ok).toBe(false);
    expect(validateDestination({ type: "MPESA", phoneNumber: "254112345678" }).ok).toBe(true);
  });

  it("needs all three bank fields", () => {
    expect(
      validateDestination({
        type: "BANK",
        bankCode: "01",
        bankAccountNumber: "1",
        bankAccountName: "A",
      }).ok
    ).toBe(true);
    expect(
      validateDestination({
        type: "BANK",
        bankCode: "01",
        bankAccountNumber: "",
        bankAccountName: "A",
      }).ok
    ).toBe(false);
  });

  it("needs a numeric bank code of up to 4 digits, and refuses I&M's own", () => {
    expect(
      validateDestination({
        type: "BANK",
        bankCode: "123x",
        bankAccountNumber: "1",
        bankAccountName: "A",
      })
    ).toMatchObject({ ok: false, fieldErrors: { bankCode: expect.any(String) } });
    expect(
      validateDestination({
        type: "BANK",
        bankCode: "57",
        bankAccountNumber: "1",
        bankAccountName: "A",
      })
    ).toMatchObject({
      ok: false,
      fieldErrors: { bankCode: expect.stringContaining("I&M account") },
    });
  });

  it("refuses a Bank payment PesaLink would, at or above 1,000,000", () => {
    const toBank = (amountWhole: string) =>
      validateDestination(
        { type: "BANK", bankCode: "01", bankAccountNumber: "1", bankAccountName: "A" },
        amountWhole
      );
    expect(toBank("999999")).toEqual({ ok: true });
    expect(toBank("1000000")).toMatchObject({
      ok: false,
      fieldErrors: { amount: expect.any(String) },
    });
    // An I&M account has no PesaLink ceiling: the same amount is fine.
    expect(
      validateDestination(
        { type: "IM_ACCOUNT", bankAccountNumber: "1", bankAccountName: "A" },
        "5000000"
      )
    ).toEqual({ ok: true });
  });

  it("caps a bank or I&M account number at 20 characters with no spaces, and the name at 100", () => {
    expect(
      validateDestination({
        type: "IM_ACCOUNT",
        bankAccountNumber: "1 2",
        bankAccountName: "A",
      })
    ).toMatchObject({ ok: false, fieldErrors: { bankAccountNumber: expect.any(String) } });
    expect(
      validateDestination({
        type: "IM_ACCOUNT",
        bankAccountNumber: "1".repeat(21),
        bankAccountName: "A",
      })
    ).toMatchObject({ ok: false, fieldErrors: { bankAccountNumber: expect.any(String) } });
    expect(
      validateDestination({
        type: "IM_ACCOUNT",
        bankAccountNumber: "1",
        bankAccountName: "x".repeat(101),
      })
    ).toMatchObject({
      ok: false,
      fieldErrors: { bankAccountName: "At most 100 characters" },
    });
  });
});

describe("who may decide", () => {
  const both = { approve: true, reject: true };
  it("lets someone else approve", () => {
    expect(platformDecision(base, 9, both)).toEqual({ approve: true, reject: true });
  });
  it("keeps the proposer from approving their own, leaving Reject open", () => {
    expect(platformDecision(base, 7, both)).toEqual({ approve: false, reject: true });
  });
});

describe("source floats", () => {
  const account = (accountType: string, ownerRef: string | null, currency = "KES") => ({
    account: {
      accountType,
      ownerRef,
      accountName: `Float ${ownerRef}`,
      currency,
      balance: "9000.00",
    },
  });
  it("offers each KES payout float by its payout account id, with name and balance", () => {
    expect(
      platformFloatOptions(
        [
          account("PAYOUT_FLOAT", "3"),
          account("PAYOUT_FLOAT", "4", "USD"),
          account("PAYOUT_FLOAT", null),
          account("COLLECTION_CLEARING", "5"),
        ],
        [
          { payoutAccountId: 3, identifier: "600111", providerCode: "SAF_KE" },
          { payoutAccountId: 4, identifier: "0100200300", providerCode: "IM_KE" },
        ]
      )
    ).toEqual([
      {
        payoutAccountId: 3,
        name: "Float 3",
        balance: "9000.00",
        currency: "KES",
        identifier: "600111",
        providerCode: "SAF_KE",
      },
    ]);
  });

  it("leaves out a float Payout doesn't list as a source of the system merchant", () => {
    expect(platformFloatOptions([account("PAYOUT_FLOAT", "3")], [])).toEqual([]);
  });

  it("lets a Safaricom float pay M-Pesa numbers, paybills and tills, and an I&M float every destination", () => {
    expect(destinationsFor("SAF_KE")).toEqual(["MPESA", "PAYBILL", "TILL"]);
    expect(destinationsFor("IM_KE")).toEqual(["MPESA", "BANK", "IM_ACCOUNT", "PAYBILL", "TILL"]);
    expect(destinationsFor("OTHER")).toEqual([]);
  });
});

describe("proposal availability", () => {
  const floatAccount = (ownerRef: string | null, currency = "KES") => ({
    account: {
      accountType: "PAYOUT_FLOAT",
      ownerRef,
      accountName: `Float ${ownerRef}`,
      currency,
      balance: "9000.00",
    },
  });
  const source = (
    payoutAccountId: number,
    accountStatus = "ACTIVE",
    assignmentStatus = "ACTIVE"
  ) => ({
    payoutAccountId,
    identifier: "600111",
    providerCode: "SAF_KE",
    accountStatus,
    assignmentStatus,
  });
  const failed = (
    endpoint: string,
    status: number | null,
    body: string | null,
    message = "API request failed"
  ) => ({
    ok: false as const,
    error: { endpoint, status, message, body },
  });

  it("offers the matching floats and says nothing when one is ready", () => {
    const result = proposalAvailability(
      { ok: true, floatAccounts: [floatAccount("1")] },
      { ok: true, data: [source(1)] }
    );
    expect(result.floats.map((f) => f.payoutAccountId)).toEqual([1]);
    expect(result.unavailable).toBeUndefined();
  });

  it("names a failed Payout lookup with the service's own message", () => {
    const result = proposalAvailability(
      { ok: true, floatAccounts: [floatAccount("1")] },
      failed(
        "GET /ops/payouts/accounts/system",
        404,
        '{"resultCode":404,"success":false,"message":"system merchant not found"}'
      )
    );
    expect(result.floats).toEqual([]);
    expect(result.unavailable).toEqual({
      tone: "danger",
      message: "Payment initiation unavailable.",
      details: [
        "Payout system accounts failed: GET /ops/payouts/accounts/system — HTTP 404: system merchant not found",
      ],
    });
  });

  it("names both lookups when both fail, keeping the transport's words when the body isn't JSON", () => {
    const result = proposalAvailability(
      failed("GET /reports/float", null, null, "API request timed out"),
      failed(
        "GET /ops/payouts/accounts/system",
        502,
        "<html>Bad gateway</html>",
        "API request failed with status 502"
      )
    );
    expect(result.unavailable?.details).toEqual([
      "Finance float report failed: GET /reports/float — no answer: API request timed out",
      "Payout system accounts failed: GET /ops/payouts/accounts/system — HTTP 502: API request failed with status 502",
    ]);
  });

  it("warns when Payout's system merchant has no accounts", () => {
    const result = proposalAvailability(
      { ok: true, floatAccounts: [floatAccount("1")] },
      { ok: true, data: [] }
    );
    expect(result.unavailable).toEqual({
      tone: "warning",
      message: "Payment initiation unavailable.",
      details: ["Payout's system merchant has no payout accounts assigned."],
    });
  });

  it("warns when no system account is active on both its account and assignment", () => {
    const result = proposalAvailability(
      { ok: true, floatAccounts: [floatAccount("1")] },
      { ok: true, data: [source(1, "ACTIVE", "INACTIVE"), source(2, "SUSPENDED")] }
    );
    expect(result.unavailable?.details).toEqual([
      "None of Payout's system accounts (1, 2) has both the account and its assignment ACTIVE.",
    ]);
  });

  it("warns when Finance has no KES float linked to Payout", () => {
    const result = proposalAvailability(
      { ok: true, floatAccounts: [floatAccount("1", "USD"), floatAccount(null)] },
      { ok: true, data: [source(1)] }
    );
    expect(result.unavailable?.details).toEqual([
      "Finance has no KES payout float linked to a Payout account.",
    ]);
  });

  it("names both sides' ids when the floats and the active accounts don't match", () => {
    const result = proposalAvailability(
      { ok: true, floatAccounts: [floatAccount("1")] },
      { ok: true, data: [source(5)] }
    );
    expect(result.unavailable?.details).toEqual([
      "Finance's KES payout floats (payout account 1) don't match Payout's active system accounts (5).",
    ]);
  });
});

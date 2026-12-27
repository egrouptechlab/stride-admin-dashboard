import { describe, expect, it } from "vitest";
import {
  DESTINATION_LABELS,
  DESTINATION_TYPES,
  chargeReportHref,
  defaultChargeQuery,
  defaultPayoutQuery,
  maskIdentifier,
  maskSensitive,
  PAYOUT_STATUSES,
  payoutListHref,
  readChargeQuery,
  readPayoutQuery,
  readPayoutTime,
} from "./model";

describe("payout list query", () => {
  it("reads good filters from the URL and drops malformed ones", () => {
    expect(
      readPayoutQuery({
        status: "SUCCESS",
        payoutType: "REFUND",
        merchantId: "1042",
        fromDay: "2026-11-01",
        toDay: "not-a-day",
        page: "3",
        size: "999",
        merchantTransactionId: "pm-1764'; drop",
      })
    ).toMatchObject({
      status: "SUCCESS",
      payoutType: "REFUND",
      merchantId: "1042",
      fromDay: "2026-11-01",
      toDay: "",
      page: 3,
      size: 10,
      merchantTransactionId: "",
    });
    expect(readPayoutQuery({ merchantId: "12a" }).merchantId).toBe("");
  });

  it("offers only the statuses payout-service accepts as a filter", () => {
    // Anything else makes the service refuse the whole list (400 on its enum).
    expect([...PAYOUT_STATUSES]).toEqual(["PENDING", "SUBMITTED", "SUCCESS", "FAILED", "UNKNOWN"]);
  });

  it("writes only what differs from the defaults", () => {
    expect(payoutListHref(defaultPayoutQuery())).toBe("/payouts/list");
    expect(payoutListHref({ ...defaultPayoutQuery(), status: "FAILED", page: 2 })).toBe(
      "/payouts/list?status=FAILED&page=2"
    );
  });
});

describe("payout charge report query", () => {
  const uuid = "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11";

  it("defaults to 10 rows while preserving an explicitly selected size", () => {
    expect(readChargeQuery({}).size).toBe(10);
    expect(readChargeQuery({ size: "25" }).size).toBe(25);
    expect(chargeReportHref({ ...defaultChargeQuery(), size: 25 })).toBe(
      "/payouts/charges?size=25"
    );
  });

  it("keeps a payout ID only when it is a whole UUID, as the service requires", () => {
    expect(readChargeQuery({ payoutPublicId: uuid }).payoutPublicId).toBe(uuid);
    expect(readChargeQuery({ payoutPublicId: "7d0c2b1e" }).payoutPublicId).toBe("");
  });

  it("keeps who paid and the payout status only from the service's values", () => {
    expect(readChargeQuery({ paidBy: "CUSTOMER", payoutStatus: "FAILED" })).toMatchObject({
      paidBy: "CUSTOMER",
      payoutStatus: "FAILED",
    });
    expect(readChargeQuery({ paidBy: "PARTNER", payoutStatus: "REVERSED" })).toMatchObject({
      paidBy: "",
      payoutStatus: "",
    });
  });

  it("writes only what differs from the defaults", () => {
    expect(chargeReportHref(defaultChargeQuery())).toBe("/payouts/charges");
    expect(chargeReportHref({ ...defaultChargeQuery(), paidBy: "MERCHANT", page: 2 })).toBe(
      "/payouts/charges?paidBy=MERCHANT&page=2"
    );
  });
});

describe("payout-service times", () => {
  it("reads a time without a zone as Nairobi time, as the service writes it", () => {
    expect(readPayoutTime("2026-12-07T09:30:00")).toBe("2026-12-07T06:30:00.000Z");
    expect(readPayoutTime("2026-12-07T09:30:00.123456")).toBe("2026-12-07T06:30:00.123Z");
  });

  it("keeps a time that carries its own zone, and refuses what it can't read", () => {
    expect(readPayoutTime("2026-12-07T09:30:00Z")).toBe("2026-12-07T09:30:00.000Z");
    expect(readPayoutTime("2026-12-07T09:30:00+01:00")).toBe("2026-12-07T08:30:00.000Z");
    expect(readPayoutTime("soon")).toBeNull();
    expect(readPayoutTime(null)).toBeNull();
  });
});

describe("masking (rule 2)", () => {
  it("keeps the first four and last three characters", () => {
    expect(maskIdentifier("254712345678")).toBe("2547•••••678");
    expect(maskIdentifier("123456")).toBe("••••••");
  });

  it("masks a legacy recipientIdentifier/accountNumber field at any depth, never destinationAccount (payout-service already masks that one)", () => {
    expect(
      maskSensitive({
        phone: "254700000001",
        recipientIdentifier: 2044699985,
        accountNumber: "0123456789012",
        amount: "200.00",
        attempts: [{ msisdn: "254711222333", status: "SUCCESS" }],
        mobile: { destinationType: "MOBILE_MONEY", destinationAccount: "254722000111" },
        pesalink: { destinationType: "PESALINK_PHONE", destinationAccount: "254733000222" },
        // Already masked by payout-service itself before it reaches the portal.
        bank: { destinationType: "BANK_ACCOUNT", destinationAccount: "9988***655" },
        paybill: { destinationType: "PAYBILL", destinationAccount: "400200" },
        till: { destinationType: "TILL", destinationAccount: "123456" },
      })
    ).toEqual({
      phone: "254700000001",
      recipientIdentifier: "2044•••985",
      accountNumber: "0123••••••012",
      amount: "200.00",
      attempts: [{ msisdn: "254711222333", status: "SUCCESS" }],
      mobile: { destinationType: "MOBILE_MONEY", destinationAccount: "254722000111" },
      pesalink: { destinationType: "PESALINK_PHONE", destinationAccount: "254733000222" },
      bank: { destinationType: "BANK_ACCOUNT", destinationAccount: "9988***655" },
      paybill: { destinationType: "PAYBILL", destinationAccount: "400200" },
      till: { destinationType: "TILL", destinationAccount: "123456" },
    });
  });
});

describe("destination types", () => {
  it("filters by payout-service's own values (payout_request.destination_type)", () => {
    expect([...DESTINATION_TYPES].sort()).toEqual(
      ["BANK_ACCOUNT", "MOBILE_MONEY", "PAYBILL", "PESALINK_PHONE", "TILL"].sort()
    );
    for (const type of DESTINATION_TYPES) expect(DESTINATION_LABELS[type]).toBeTruthy();
  });
});

import { describe, expect, it } from "vitest";
import {
  maskIdentifier,
  maskSensitive,
  payoutListHref,
  readPayoutQuery,
  defaultPayoutQuery,
} from "./model";

describe("payout list query", () => {
  it("reads good filters from the URL and drops malformed ones", () => {
    expect(
      readPayoutQuery({
        status: "SUCCESS",
        serviceCode: "MOBILE_MONEY",
        fromDay: "2026-11-01",
        toDay: "not-a-day",
        page: "3",
        size: "999",
        merchantTransactionId: "pm-1764'; drop",
      })
    ).toMatchObject({
      status: "SUCCESS",
      serviceCode: "MOBILE_MONEY",
      fromDay: "2026-11-01",
      toDay: "",
      page: 3,
      size: 25,
      merchantTransactionId: "",
    });
  });

  it("writes only what differs from the defaults", () => {
    expect(payoutListHref(defaultPayoutQuery())).toBe("/payouts/list");
    expect(payoutListHref({ ...defaultPayoutQuery(), status: "FAILED", page: 2 })).toBe(
      "/payouts/list?status=FAILED&page=2"
    );
  });
});

describe("masking (rule 2)", () => {
  it("keeps the first four and last three characters", () => {
    expect(maskIdentifier("254712345678")).toBe("2547•••••678");
    expect(maskIdentifier("123456")).toBe("••••••");
  });

  it("masks phone and account numbers at any depth, and nothing else", () => {
    expect(
      maskSensitive({
        phone: "254700000001",
        recipientIdentifier: 2044699985,
        phoneMasked: "2547****001",
        amount: "200.00",
        attempts: [{ msisdn: "254711222333", status: "SUCCESS" }],
      })
    ).toEqual({
      phone: "2547•••••001",
      recipientIdentifier: "2044•••985",
      phoneMasked: "2547****001",
      amount: "200.00",
      attempts: [{ msisdn: "2547•••••333", status: "SUCCESS" }],
    });
  });
});

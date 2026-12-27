import { describe, expect, it } from "vitest";
import {
  defaultMerchantPayoutQuery,
  defaultMerchantReceiptQuery,
  MERCHANT_RECEIPT_STATUSES,
  merchantCollectionsHref,
  merchantPayoutsHref,
  readMerchantPayoutQuery,
  readMerchantReceiptQuery,
} from "./model";

describe("merchant payouts query", () => {
  it("reads a good status, page and size from the URL and drops malformed ones", () => {
    expect(readMerchantPayoutQuery({ status: "SUCCESS", page: "3", size: "25" })).toEqual({
      status: "SUCCESS",
      page: 3,
      size: 25,
    });
    expect(readMerchantPayoutQuery({ status: "not-a-status", page: "0", size: "7" })).toEqual({
      status: "",
      page: 1,
      size: 10,
    });
    expect(readMerchantPayoutQuery({})).toEqual(defaultMerchantPayoutQuery());
  });

  it("writes only what differs from the defaults", () => {
    expect(merchantPayoutsHref(defaultMerchantPayoutQuery())).toBe("/merchant/payouts");
    expect(merchantPayoutsHref({ status: "FAILED", page: 2, size: 10 })).toBe(
      "/merchant/payouts?status=FAILED&page=2"
    );
    expect(merchantPayoutsHref({ status: "", page: 1, size: 25 })).toBe(
      "/merchant/payouts?size=25"
    );
  });
});

describe("merchant collections query", () => {
  it("reads a good status, page and size from the URL and drops malformed ones", () => {
    expect(readMerchantReceiptQuery({ status: "ALLOCATED", page: "2", size: "50" })).toEqual({
      status: "ALLOCATED",
      page: 2,
      size: 50,
    });
    expect(readMerchantReceiptQuery({ status: "not-a-status", page: "-1", size: "9" })).toEqual({
      status: "",
      page: 1,
      size: 10,
    });
    expect(readMerchantReceiptQuery({})).toEqual(defaultMerchantReceiptQuery());
  });

  it("offers every status but SUSPENSE: a receipt still in suspense has no merchant yet", () => {
    expect([...MERCHANT_RECEIPT_STATUSES]).toEqual([
      "ALLOCATED",
      "REVERSAL_PENDING",
      "REFUNDED",
      "REVERSED",
    ]);
    expect(readMerchantReceiptQuery({ status: "SUSPENSE" }).status).toBe("");
  });

  it("writes only what differs from the defaults", () => {
    expect(merchantCollectionsHref(defaultMerchantReceiptQuery())).toBe("/merchant/collections");
    expect(merchantCollectionsHref({ status: "REFUNDED", page: 2, size: 10 })).toBe(
      "/merchant/collections?status=REFUNDED&page=2"
    );
  });
});

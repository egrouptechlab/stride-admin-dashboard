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
  it("reads a good status, reference, destination account, page and size from the URL and drops malformed ones", () => {
    expect(
      readMerchantPayoutQuery({
        status: "SUCCESS",
        merchantTransactionId: "mtx-1",
        destinationAccount: "254710330334",
        page: "3",
        size: "25",
      })
    ).toEqual({
      status: "SUCCESS",
      merchantTransactionId: "mtx-1",
      destinationAccount: "254710330334",
      page: 3,
      size: 25,
    });
    expect(
      readMerchantPayoutQuery({
        status: "not-a-status",
        merchantTransactionId: "  ",
        destinationAccount: "  ",
        page: "0",
        size: "7",
      })
    ).toEqual({
      status: "",
      merchantTransactionId: "",
      destinationAccount: "",
      page: 1,
      size: 10,
    });
    expect(readMerchantPayoutQuery({})).toEqual(defaultMerchantPayoutQuery());
  });

  it("writes only what differs from the defaults", () => {
    expect(merchantPayoutsHref(defaultMerchantPayoutQuery())).toBe("/merchant/payouts");
    expect(
      merchantPayoutsHref({
        status: "FAILED",
        merchantTransactionId: "",
        destinationAccount: "",
        page: 2,
        size: 10,
      })
    ).toBe("/merchant/payouts?status=FAILED&page=2");
    expect(
      merchantPayoutsHref({
        status: "",
        merchantTransactionId: "mtx-1",
        destinationAccount: "254710330334",
        page: 1,
        size: 25,
      })
    ).toBe(
      "/merchant/payouts?merchantTransactionId=mtx-1&destinationAccount=254710330334&size=25"
    );
  });
});

describe("merchant collections query", () => {
  it("reads a good status, reference, page and size from the URL and drops malformed ones", () => {
    expect(
      readMerchantReceiptQuery({
        status: "ALLOCATED",
        providerTransactionId: "ptx-1",
        page: "2",
        size: "50",
      })
    ).toEqual({
      status: "ALLOCATED",
      providerTransactionId: "ptx-1",
      page: 2,
      size: 50,
    });
    expect(
      readMerchantReceiptQuery({
        status: "not-a-status",
        providerTransactionId: "",
        page: "-1",
        size: "9",
      })
    ).toEqual({
      status: "",
      providerTransactionId: "",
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
    expect(
      merchantCollectionsHref({
        status: "REFUNDED",
        providerTransactionId: "",
        page: 2,
        size: 10,
      })
    ).toBe("/merchant/collections?status=REFUNDED&page=2");
    expect(
      merchantCollectionsHref({ status: "", providerTransactionId: "ptx-9", page: 1, size: 10 })
    ).toBe("/merchant/collections?providerTransactionId=ptx-9");
  });
});

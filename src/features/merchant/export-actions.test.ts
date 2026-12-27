import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
}));

const listPayouts = vi.hoisted(() => vi.fn());
const listCollections = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({
  listMerchantPayouts: listPayouts,
  listMerchantCollections: listCollections,
}));

import { exportMerchantCollectionsAction, exportMerchantPayoutsAction } from "./export-actions";

/** A payout-service page of `count` rows, numbered from `first`, of `total` in all. */
const payoutPage = (first: number, count: number, total: number) => ({
  ok: true as const,
  data: {
    content: Array.from({ length: count }, (_, i) => ({
      payoutId: `P${first + i}`,
      merchantTransactionId: `mtx-${first + i}`,
      status: "SUCCESS",
      statusDescription: null,
      destinationType: "MOBILE_MONEY",
      destinationAccount: "254700000001",
      payoutAccountIdentifier: "600111",
      serviceCode: "MOBILE_MONEY",
      payoutAccountName: "Acme B2C",
      providerName: "Safaricom",
      amount: "100.00",
      currency: "KES",
      customerCharges: "0.00",
      merchantCharges: "5.00",
      submittedAt: "2026-12-07T09:30:00",
      completedAt: "2026-12-07T09:30:05",
    })),
    page: 0,
    size: 100,
    totalElements: total,
    totalPages: Math.ceil(total / 100),
  },
});

/** A collection-service page of `count` rows, numbered from `first`, of `total` in all. */
const collectionPage = (first: number, count: number, total: number) => ({
  ok: true as const,
  data: {
    records: Array.from({ length: count }, (_, i) => ({
      publicId: `r-${first + i}`,
      providerTransactionId: `SKD${first + i}`,
      amount: "250.00",
      totalCharges: "0.00",
      netAmount: "250.00",
      status: "ALLOCATED",
      statusDescription: null,
      receivedAt: "2026-12-07T10:00:00",
      createdAt: "2026-12-07T10:00:00",
      allocatedAt: "2026-12-07T10:00:01",
      allocationMethod: "AUTO",
      paymentRequestPublicId: null,
      referenceCode: "REF1",
      merchantBillRef: "INV-1",
      serviceCode: "MOBILE_MONEY",
      collectionAccountName: "Acme till",
      shortcode: "123456",
      providerName: "Safaricom",
      currencyCode: "KES",
    })),
    pageNumber: 0,
    pageSize: 100,
    totalRecords: total,
    totalPages: Math.ceil(total / 100),
  },
});

beforeEach(() => {
  listPayouts.mockReset();
  listCollections.mockReset();
});

describe("exportMerchantPayoutsAction", () => {
  it("refuses without merchant.payout.view and calls nothing", async () => {
    can.codes = new Set();
    expect(await exportMerchantPayoutsAction({})).toMatchObject({ success: false });
    expect(listPayouts).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV, named by the EAT day", async () => {
    can.codes = new Set(["merchant.payout.view"]);
    listPayouts
      .mockResolvedValueOnce(payoutPage(1, 100, 101))
      .mockResolvedValueOnce(payoutPage(101, 1, 101));

    const result = await exportMerchantPayoutsAction({ status: "SUCCESS" });

    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^payouts-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Payout ID","Reference","Status"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"P101"');
    expect(listPayouts.mock.calls[0][0]).toMatchObject({
      status: "SUCCESS",
      page: 1,
      size: 100,
    });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    can.codes = new Set(["merchant.payout.view"]);
    listPayouts.mockResolvedValueOnce(payoutPage(1, 100, 10_001));

    expect(await exportMerchantPayoutsAction({})).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

describe("exportMerchantCollectionsAction", () => {
  it("refuses without merchant.collection.view and calls nothing", async () => {
    can.codes = new Set();
    expect(await exportMerchantCollectionsAction({})).toMatchObject({ success: false });
    expect(listCollections).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV, named by the EAT day", async () => {
    can.codes = new Set(["merchant.collection.view"]);
    listCollections
      .mockResolvedValueOnce(collectionPage(1, 100, 101))
      .mockResolvedValueOnce(collectionPage(101, 1, 101));

    const result = await exportMerchantCollectionsAction({ status: "ALLOCATED" });

    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^collections-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(
      /^"Public ID","Reference","Provider transaction ID","Payer","Payer phone","Status"/
    );
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"r-101"');
    expect(listCollections.mock.calls[0][0]).toMatchObject({
      status: "ALLOCATED",
      page: 1,
      size: 100,
    });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    can.codes = new Set(["merchant.collection.view"]);
    listCollections.mockResolvedValueOnce(collectionPage(1, 100, 10_001));

    expect(await exportMerchantCollectionsAction({})).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

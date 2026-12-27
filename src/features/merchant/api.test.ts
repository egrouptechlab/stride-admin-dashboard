import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const mocks = vi.hoisted(() => ({
  identity: { userId: 9, roles: "ROLE_MERCHANT", organisationId: 7 },
  financeRequest: vi.fn(),
  payoutRequest: vi.fn(),
  collectionRequest: vi.fn(),
}));

vi.mock("@/lib/auth/session-server", () => ({
  requireMerchantIdentity: async () => mocks.identity,
}));
vi.mock("@/lib/api/finance-service", () => ({
  createFinanceServiceClientForMerchant: () => ({ request: mocks.financeRequest }),
}));
vi.mock("@/lib/api/payout-service", () => ({
  createPayoutServiceClientForMerchant: () => ({ request: mocks.payoutRequest }),
}));
vi.mock("@/lib/api/collection-service-transport", () => ({
  createCollectionServiceClientForMerchant: () => ({ request: mocks.collectionRequest }),
}));

import { ApiTransportError } from "@/lib/api/live-transport";
import {
  getMerchantBalances,
  getMerchantCollection,
  getMerchantOverview,
  getMerchantPayout,
  listMerchantCollections,
  listMerchantPayoutAccounts,
  listMerchantPayoutCharges,
  listMerchantPayouts,
  submitMerchantPayout,
} from "./api";

type RequestMock = (
  req: unknown,
  schema: { parse: (value: unknown) => unknown }
) => Promise<unknown>;

const answering = (body: unknown) => vi.fn<RequestMock>(async (_req, schema) => schema.parse(body));

const failing = (error: unknown) =>
  vi.fn<RequestMock>(async () => {
    throw error;
  });

const balanceBody = {
  success: true,
  payload: [{ currencyCode: "KES", available: "1500.00", reserved: "0.00" }],
};
const payoutPageBody = {
  content: [
    {
      payoutId: "7d0c",
      merchantTransactionId: "pm-1",
      status: "SUCCESS",
      statusDescription: "Provider confirmed payout",
      destinationType: "MOBILE_MONEY",
      destinationAccount: "254700000001",
      payoutAccountIdentifier: "600111",
      serviceCode: "MOBILE_MONEY",
      payoutAccountName: "Acme B2C",
      providerName: "Safaricom",
      amount: "100.00",
      currency: "KES",
      customerCharges: "0.00",
      merchantCharges: "12.50",
      submittedAt: "2026-12-07T09:30:00",
      completedAt: "2026-12-07T09:30:05",
    },
  ],
  page: 0,
  size: 5,
  totalElements: 1,
  totalPages: 1,
};
const collectionPageBody = {
  success: true,
  payload: {
    records: [
      {
        publicId: "r-1",
        providerTransactionId: "SKD1",
        amount: "250.00",
        totalCharges: "0.00",
        netAmount: "250.00",
        status: "ALLOCATED",
        statusDescription: "Payment allocated to the payment request",
        receivedAt: "2026-12-07T10:00:00",
        createdAt: "2026-12-07T10:00:00",
        allocatedAt: "2026-12-07T10:00:01",
        allocationMethod: "AUTO",
        paymentRequestPublicId: "pr-1",
        referenceCode: "REF1",
        merchantBillRef: "INV-1",
        serviceCode: "MOBILE_MONEY",
        collectionAccountName: "Acme till",
        shortcode: "123456",
        providerName: "Safaricom",
        currencyCode: "KES",
      },
    ],
    pageNumber: 0,
    pageSize: 5,
    totalRecords: 1,
    totalPages: 1,
  },
};

afterEach(() => vi.clearAllMocks());

describe("getMerchantBalances", () => {
  it("returns the caller's balance, by currency", async () => {
    mocks.financeRequest = answering(balanceBody);

    const result = await getMerchantBalances();

    expect(result).toEqual({
      ok: true,
      data: [{ currencyCode: "KES", available: "1500.00", reserved: "0.00" }],
    });
    expect(mocks.financeRequest).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/balance" }),
      expect.anything()
    );
  });
});

describe("getMerchantOverview", () => {
  it("returns the caller's five most recent payouts and collections", async () => {
    mocks.payoutRequest = answering(payoutPageBody);
    mocks.collectionRequest = answering(collectionPageBody);

    const { recentPayouts, recentCollections } = await getMerchantOverview();

    expect(recentPayouts.ok && recentPayouts.data.map((row) => row.payoutId)).toEqual(["7d0c"]);
    expect(recentCollections.ok && recentCollections.data.map((row) => row.publicId)).toEqual([
      "r-1",
    ]);
  });

  it("asks each list for only the five most recent, newest first", async () => {
    mocks.payoutRequest = answering(payoutPageBody);
    mocks.collectionRequest = answering(collectionPageBody);

    await getMerchantOverview();

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ query: { page: 0, size: 5 } }),
      expect.anything()
    );
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ query: { page: 0, size: 5 } }),
      expect.anything()
    );
  });

  it("keeps the other read when one service fails", async () => {
    mocks.payoutRequest = failing(
      new ApiTransportError("http", "payout-service answered 500", 500)
    );
    mocks.collectionRequest = answering(collectionPageBody);

    const { recentPayouts, recentCollections } = await getMerchantOverview();

    expect(recentCollections.ok).toBe(true);
    expect(recentPayouts).toMatchObject({ ok: false, error: { status: 500 } });
  });
});

describe("listMerchantPayouts", () => {
  it("asks for the requested status and one page, 0-based for payout-service", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    const result = await listMerchantPayouts({ status: "SUCCESS", page: 2, size: 10 });

    expect(result).toMatchObject({ ok: true, data: { totalElements: 1 } });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/payout",
        query: { status: "SUCCESS", page: 1, size: 10 },
      }),
      expect.anything()
    );
  });

  it("asks payout-service for the chosen page size", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    await listMerchantPayouts({ status: "", page: 1, size: 25 });

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ query: { status: undefined, page: 0, size: 25 } }),
      expect.anything()
    );
  });

  it("omits status from the query when none is chosen", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    await listMerchantPayouts({ status: "", page: 1, size: 10 });

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ query: { status: undefined, page: 0, size: 10 } }),
      expect.anything()
    );
  });
});

describe("listMerchantPayoutAccounts", () => {
  it("returns the caller's own payout sources, raw (no envelope)", async () => {
    mocks.payoutRequest = answering([
      {
        payoutAccountId: 11,
        accountType: "B2C_SHORTCODE",
        identifier: "600111",
        name: "Acme B2C",
        currencyCode: "KES",
        providerCode: "SAF_KE",
        providerName: "Safaricom",
        accountStatus: "ACTIVE",
        assignmentStatus: "ASSIGNED",
      },
    ]);

    const result = await listMerchantPayoutAccounts();

    expect(result).toMatchObject({
      ok: true,
      data: [{ payoutAccountId: 11, providerCode: "SAF_KE" }],
    });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/payout/accounts" }),
      expect.anything()
    );
  });
});

describe("submitMerchantPayout", () => {
  it("submits to Finance's /payouts and reads its raw (unenveloped) reply", async () => {
    mocks.financeRequest = answering({
      payoutId: "7d0c",
      merchantTransactionId: "mtx-1",
      status: "SUBMITTED",
    });

    const result = await submitMerchantPayout({ merchantTransactionId: "mtx-1", amount: 100 });

    expect(result).toEqual({
      ok: true,
      data: { payoutId: "7d0c", merchantTransactionId: "mtx-1", status: "SUBMITTED" },
    });
    expect(mocks.financeRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts",
        body: { merchantTransactionId: "mtx-1", amount: 100 },
      }),
      expect.anything()
    );
  });

  it("turns an HTTP refusal into the service's own status, code and message", async () => {
    mocks.financeRequest = failing(
      new ApiTransportError("http", "finance-service answered 422", 422, {
        body: JSON.stringify({ message: "Not enough balance", errorCode: "INSUFFICIENT_BALANCE" }),
      })
    );

    const result = await submitMerchantPayout({
      merchantTransactionId: "mtx-2",
      amount: 1_000_000,
    });

    expect(result).toEqual({
      ok: false,
      status: 422,
      code: "INSUFFICIENT_BALANCE",
      message: "Not enough balance",
    });
  });
});

describe("listMerchantCollections", () => {
  it("asks for the requested status and one page, 0-based for collection-service", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    const result = await listMerchantCollections({ status: "ALLOCATED", page: 2, size: 10 });

    expect(result).toMatchObject({ ok: true, data: { totalRecords: 1 } });
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/payments/c2b",
        query: { status: "ALLOCATED", page: 1, size: 10 },
      }),
      expect.anything()
    );
  });

  it("asks collection-service for the chosen page size", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    await listMerchantCollections({ status: "", page: 1, size: 25 });

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ query: { status: undefined, page: 0, size: 25 } }),
      expect.anything()
    );
  });

  it("omits status from the query when none is chosen", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    await listMerchantCollections({ status: "", page: 1, size: 10 });

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ query: { status: undefined, page: 0, size: 10 } }),
      expect.anything()
    );
  });
});

describe("getMerchantCollection", () => {
  it("reads one receipt by public ID, unwrapped from Collection's envelope", async () => {
    mocks.collectionRequest = answering({
      success: true,
      payload: collectionPageBody.payload.records[0],
    });

    const result = await getMerchantCollection("r-1");

    expect(result).toMatchObject({ ok: true, data: { publicId: "r-1" } });
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", path: "/payments/c2b/r-1" }),
      expect.anything()
    );
  });

  it("carries a 404 through as a failed read, for the page to turn into notFound()", async () => {
    mocks.collectionRequest = failing(
      new ApiTransportError("http", "collection-service answered 404", 404)
    );

    const result = await getMerchantCollection("missing");

    expect(result).toMatchObject({ ok: false, error: { status: 404 } });
  });
});

describe("getMerchantPayout", () => {
  it("reads one payout by ID, raw (no envelope)", async () => {
    mocks.payoutRequest = answering(payoutPageBody.content[0]);

    const result = await getMerchantPayout("7d0c");

    expect(result).toMatchObject({ ok: true, data: { payoutId: "7d0c" } });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", path: "/payout/7d0c" }),
      expect.anything()
    );
  });

  it("carries a 404 through as a failed read, for the page to turn into notFound()", async () => {
    mocks.payoutRequest = failing(
      new ApiTransportError("http", "payout-service answered 404", 404)
    );

    const result = await getMerchantPayout("missing");

    expect(result).toMatchObject({ ok: false, error: { status: 404 } });
  });
});

describe("listMerchantPayoutCharges", () => {
  it("reads the payout's charges, raw (no envelope)", async () => {
    mocks.payoutRequest = answering([
      {
        chargeTypeCode: "PROVIDER_FEE",
        chargeTypeName: "Provider fee",
        baseAmount: "100.00",
        amount: "12.50",
        paidBy: "MERCHANT",
        ledgerAccountCode: "MERCHANT_CHARGES",
      },
    ]);

    const result = await listMerchantPayoutCharges("7d0c");

    expect(result).toMatchObject({
      ok: true,
      data: [{ chargeTypeCode: "PROVIDER_FEE", paidBy: "MERCHANT" }],
    });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ method: "GET", path: "/payout/7d0c/charges" }),
      expect.anything()
    );
  });
});

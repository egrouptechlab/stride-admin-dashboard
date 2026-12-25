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
import { getMerchantOverview } from "./api";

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

describe("getMerchantOverview", () => {
  it("returns the caller's balance and its five most recent payouts and collections", async () => {
    mocks.financeRequest = answering(balanceBody);
    mocks.payoutRequest = answering(payoutPageBody);
    mocks.collectionRequest = answering(collectionPageBody);

    const { balances, recentPayouts, recentCollections } = await getMerchantOverview();

    expect(balances).toEqual({
      ok: true,
      data: [{ currencyCode: "KES", available: "1500.00", reserved: "0.00" }],
    });
    expect(recentPayouts.ok && recentPayouts.data.map((row) => row.payoutId)).toEqual(["7d0c"]);
    expect(recentCollections.ok && recentCollections.data.map((row) => row.publicId)).toEqual([
      "r-1",
    ]);
  });

  it("asks each list for only the five most recent, newest first", async () => {
    mocks.financeRequest = answering(balanceBody);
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

  it("keeps the other two reads when one service fails", async () => {
    mocks.financeRequest = answering(balanceBody);
    mocks.payoutRequest = failing(
      new ApiTransportError("http", "payout-service answered 500", 500)
    );
    mocks.collectionRequest = answering(collectionPageBody);

    const { balances, recentPayouts, recentCollections } = await getMerchantOverview();

    expect(balances.ok).toBe(true);
    expect(recentCollections.ok).toBe(true);
    expect(recentPayouts).toMatchObject({ ok: false, error: { status: 500 } });
  });
});

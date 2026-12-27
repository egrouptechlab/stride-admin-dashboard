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
  getMerchantActivity,
  getMerchantBalances,
  getMerchantCollection,
  getMerchantOverview,
  getMerchantPayout,
  getMerchantStats,
  getMerchantStatusBreakdown,
  listMerchantCollectionAccounts,
  listMerchantCollections,
  listMerchantPayoutAccounts,
  listMerchantPayoutCharges,
  listMerchantPayoutServices,
  listMerchantPayouts,
  listMerchantServices,
  requestMerchantCollectionPush,
  searchMerchantCollectionsByPhone,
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

describe("getMerchantStats", () => {
  it("reads each service's exact total and the money summed over the rows read, unfiltered", async () => {
    mocks.payoutRequest = answering({ ...payoutPageBody, totalElements: 37 });
    mocks.collectionRequest = answering({
      ...collectionPageBody,
      payload: { ...collectionPageBody.payload, totalRecords: 23 },
    });

    const { totalPayouts, totalCollections } = await getMerchantStats();

    expect(totalPayouts).toEqual({
      ok: true,
      data: { count: 37, amounts: [{ currencyCode: "KES", amount: "100" }], coverage: [1, 37] },
    });
    expect(totalCollections).toEqual({
      ok: true,
      data: { count: 23, amounts: [{ currencyCode: "KES", amount: "250" }], coverage: [1, 23] },
    });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          submittedFrom: undefined,
          submittedTo: undefined,
          page: 0,
          size: 100,
        }),
      }),
      expect.anything()
    );
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          receivedFrom: undefined,
          receivedTo: undefined,
          page: 0,
          size: 100,
        }),
      }),
      expect.anything()
    );
  });

  it("keeps the other total when one service fails", async () => {
    mocks.payoutRequest = failing(
      new ApiTransportError("http", "payout-service answered 500", 500)
    );
    mocks.collectionRequest = answering(collectionPageBody);

    const { totalPayouts, totalCollections } = await getMerchantStats();

    expect(totalCollections.ok).toBe(true);
    expect(totalPayouts).toMatchObject({ ok: false, error: { status: 500 } });
  });
});

describe("getMerchantStatusBreakdown", () => {
  it("reads every payout and collection status's own exact count", async () => {
    const payoutTotals: Record<string, number> = {
      PENDING: 1,
      SUBMITTED: 2,
      SUCCESS: 30,
      FAILED: 3,
      UNKNOWN: 1,
    };
    const collectionTotals: Record<string, number> = {
      ALLOCATED: 20,
      REVERSAL_PENDING: 1,
      REFUNDED: 2,
      REVERSED: 0,
    };
    mocks.payoutRequest = vi.fn<RequestMock>(async (req, schema) =>
      schema.parse({
        ...payoutPageBody,
        totalElements: payoutTotals[(req as { query: { status: string } }).query.status],
      })
    );
    mocks.collectionRequest = vi.fn<RequestMock>(async (req, schema) =>
      schema.parse({
        ...collectionPageBody,
        payload: {
          ...collectionPageBody.payload,
          totalRecords: collectionTotals[(req as { query: { status: string } }).query.status],
        },
      })
    );

    const { payouts, collections } = await getMerchantStatusBreakdown();

    expect(payouts).toEqual({
      ok: true,
      data: [
        { status: "PENDING", count: 1 },
        { status: "SUBMITTED", count: 2 },
        { status: "SUCCESS", count: 30 },
        { status: "FAILED", count: 3 },
        { status: "UNKNOWN", count: 1 },
      ],
    });
    expect(collections).toEqual({
      ok: true,
      data: [
        { status: "ALLOCATED", count: 20 },
        { status: "REVERSAL_PENDING", count: 1 },
        { status: "REFUNDED", count: 2 },
        { status: "REVERSED", count: 0 },
      ],
    });
  });

  it("fails the whole breakdown, not a zero slice, when one status read fails", async () => {
    mocks.payoutRequest = failing(
      new ApiTransportError("http", "payout-service answered 500", 500)
    );
    mocks.collectionRequest = answering(collectionPageBody);

    const { payouts, collections } = await getMerchantStatusBreakdown();

    expect(payouts).toMatchObject({ ok: false, error: { status: 500 } });
    expect(collections.ok).toBe(true);
  });
});

describe("getMerchantActivity", () => {
  const now = new Date("2026-12-07T12:00:00Z");

  function periodSamplePayouts() {
    mocks.payoutRequest = vi.fn<RequestMock>(async (req, schema) => {
      const query = (req as { query: Record<string, unknown> }).query;
      if (query.status) {
        const totals: Record<string, number> = {
          PENDING: 0,
          SUBMITTED: 0,
          SUCCESS: 2,
          FAILED: 0,
          UNKNOWN: 0,
        };
        return schema.parse({
          ...payoutPageBody,
          totalElements: totals[query.status as string] ?? 0,
        });
      }
      if (query.size === 1) return schema.parse({ ...payoutPageBody, totalElements: 5 });
      return schema.parse({
        ...payoutPageBody,
        content: [
          { ...payoutPageBody.content[0], amount: "100.00" },
          { ...payoutPageBody.content[0], amount: "50.00" },
        ],
        totalElements: 2,
        totalPages: 1,
      });
    });
  }

  function periodSampleCollections() {
    mocks.collectionRequest = vi.fn<RequestMock>(async (req, schema) => {
      const query = (req as { query: Record<string, unknown> }).query;
      if (query.status) {
        const totals: Record<string, number> = {
          ALLOCATED: 1,
          REVERSAL_PENDING: 0,
          REFUNDED: 0,
          REVERSED: 0,
        };
        return schema.parse({
          ...collectionPageBody,
          payload: {
            ...collectionPageBody.payload,
            totalRecords: totals[query.status as string] ?? 0,
          },
        });
      }
      if (query.size === 1)
        return schema.parse({
          ...collectionPageBody,
          payload: { ...collectionPageBody.payload, totalRecords: 3 },
        });
      return schema.parse({
        ...collectionPageBody,
        payload: {
          ...collectionPageBody.payload,
          records: [{ ...collectionPageBody.payload.records[0], amount: "250.00" }],
          totalRecords: 1,
          totalPages: 1,
        },
      });
    });
  }

  it("sums the period's own rows and keeps each service's exact counts", async () => {
    periodSamplePayouts();
    periodSampleCollections();

    const activity = await getMerchantActivity({ preset: "today" }, now);

    expect(activity.period).toEqual({ fromDay: "2026-12-07", toDay: "2026-12-07" });
    expect(activity.previous).toEqual({ fromDay: "2026-12-06", toDay: "2026-12-06" });
    expect(activity.payouts).toEqual({
      ok: true,
      data: {
        count: 2,
        previousCount: 5,
        amounts: [{ currencyCode: "KES", amount: "150" }],
        coverage: [2, 2],
      },
    });
    expect(activity.collections).toEqual({
      ok: true,
      data: {
        count: 1,
        previousCount: 3,
        amounts: [{ currencyCode: "KES", amount: "250" }],
        coverage: [1, 1],
      },
    });
    expect(activity.payoutsByStatus).toEqual({
      ok: true,
      data: [
        { status: "PENDING", count: 0 },
        { status: "SUBMITTED", count: 0 },
        { status: "SUCCESS", count: 2 },
        { status: "FAILED", count: 0 },
        { status: "UNKNOWN", count: 0 },
      ],
    });
  });

  it("asks payout-service for the period by submittedFrom/submittedTo", async () => {
    periodSamplePayouts();
    periodSampleCollections();

    await getMerchantActivity({ preset: "today" }, now);

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          submittedFrom: "2026-12-07",
          submittedTo: "2026-12-07",
          size: 100,
          page: 0,
        }),
      }),
      expect.anything()
    );
  });

  it("asks collection-service for the period by receivedFrom/receivedTo", async () => {
    periodSamplePayouts();
    periodSampleCollections();

    await getMerchantActivity({ preset: "today" }, now);

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({
          receivedFrom: "2026-12-07",
          receivedTo: "2026-12-07",
          size: 100,
          page: 0,
        }),
      }),
      expect.anything()
    );
  });

  it("keeps collections' own total when the payout period sample fails", async () => {
    mocks.payoutRequest = failing(
      new ApiTransportError("http", "payout-service answered 500", 500)
    );
    periodSampleCollections();

    const activity = await getMerchantActivity({ preset: "today" }, now);

    expect(activity.payouts).toMatchObject({ ok: false, error: { status: 500 } });
    expect(activity.collections.ok).toBe(true);
  });
});

describe("listMerchantPayouts", () => {
  it("asks for the requested status and one page, 0-based for payout-service", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    const result = await listMerchantPayouts({
      status: "SUCCESS",
      merchantTransactionId: "",
      destinationAccount: "",
      page: 2,
      size: 10,
    });

    expect(result).toMatchObject({ ok: true, data: { totalElements: 1 } });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/payout",
        query: {
          status: "SUCCESS",
          merchantTransactionId: undefined,
          destinationAccount: undefined,
          page: 1,
          size: 10,
        },
      }),
      expect.anything()
    );
  });

  it("asks payout-service for the chosen merchant transaction ID", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    await listMerchantPayouts({
      status: "",
      merchantTransactionId: "mtx-1",
      destinationAccount: "",
      page: 1,
      size: 10,
    });

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          merchantTransactionId: "mtx-1",
          destinationAccount: undefined,
          page: 0,
          size: 10,
        },
      }),
      expect.anything()
    );
  });

  it("asks payout-service for the chosen destination number/account", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    await listMerchantPayouts({
      status: "",
      merchantTransactionId: "",
      destinationAccount: "254710330334",
      page: 1,
      size: 10,
    });

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          merchantTransactionId: undefined,
          destinationAccount: "254710330334",
          page: 0,
          size: 10,
        },
      }),
      expect.anything()
    );
  });

  it("asks payout-service for the chosen page size", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    await listMerchantPayouts({
      status: "",
      merchantTransactionId: "",
      destinationAccount: "",
      page: 1,
      size: 25,
    });

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          merchantTransactionId: undefined,
          destinationAccount: undefined,
          page: 0,
          size: 25,
        },
      }),
      expect.anything()
    );
  });

  it("omits status from the query when none is chosen", async () => {
    mocks.payoutRequest = answering(payoutPageBody);

    await listMerchantPayouts({
      status: "",
      merchantTransactionId: "",
      destinationAccount: "",
      page: 1,
      size: 10,
    });

    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          merchantTransactionId: undefined,
          destinationAccount: undefined,
          page: 0,
          size: 10,
        },
      }),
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

describe("listMerchantPayoutServices", () => {
  it("returns the caller's own payout services, raw (no envelope)", async () => {
    mocks.payoutRequest = answering([
      { serviceCode: "PAYOUTS", minAmount: "1.00", maxAmount: "500000.00", status: "ACTIVE" },
    ]);

    const result = await listMerchantPayoutServices();

    expect(result).toMatchObject({
      ok: true,
      data: [{ serviceCode: "PAYOUTS", status: "ACTIVE" }],
    });
    expect(mocks.payoutRequest).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/payout/services" }),
      expect.anything()
    );
  });
});

describe("listMerchantServices", () => {
  it("returns the caller's own services from the envelope's payload", async () => {
    mocks.collectionRequest = answering({
      success: true,
      payload: [
        { serviceCode: "MOBILE_MONEY", minAmount: "1.00", maxAmount: "500000.00", status: "ACTIVE" },
      ],
    });

    const result = await listMerchantServices();

    expect(result).toMatchObject({
      ok: true,
      data: [{ serviceCode: "MOBILE_MONEY", status: "ACTIVE" }],
    });
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/charge/services" }),
      expect.anything()
    );
  });
});

describe("listMerchantCollectionAccounts", () => {
  it("returns the caller's own paybill/till links from the envelope's payload", async () => {
    mocks.collectionRequest = answering({
      success: true,
      payload: [
        {
          collectionAccountId: 4,
          shortcode: "4320889",
          accountName: "Stride Collections",
          accountType: "PAYBILL",
          providerCode: "MPESA",
          providerName: "Safaricom M-Pesa",
          currencyCode: "KES",
          status: "ACTIVE",
          accountStatus: "ACTIVE",
        },
      ],
    });

    const result = await listMerchantCollectionAccounts();

    expect(result).toMatchObject({
      ok: true,
      data: [{ shortcode: "4320889", providerCode: "MPESA" }],
    });
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/charge/accounts" }),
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

describe("requestMerchantCollectionPush", () => {
  it("submits to Finance's /collections/push and reads its enveloped reply, like every other collection-service call", async () => {
    mocks.financeRequest = answering({
      success: true,
      payload: {
        publicId: "pr-1",
        status: "PENDING",
        amount: "100.00",
        customerCharges: "0.00",
        customerAmount: "100.00",
        referenceCode: "REF1",
      },
    });

    const result = await requestMerchantCollectionPush({
      merchantTransactionId: "mtx-1",
      msisdn: "254700000000",
      amount: 100,
    });

    expect(result).toEqual({
      ok: true,
      data: {
        publicId: "pr-1",
        status: "PENDING",
        amount: "100.00",
        customerCharges: "0.00",
        customerAmount: "100.00",
        referenceCode: "REF1",
      },
    });
    expect(mocks.financeRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/collections/push",
        body: { merchantTransactionId: "mtx-1", msisdn: "254700000000", amount: 100 },
      }),
      expect.anything()
    );
  });

  it("turns an HTTP refusal into the service's own status, code and message", async () => {
    mocks.financeRequest = failing(
      new ApiTransportError("http", "finance-service answered 422", 422, {
        body: JSON.stringify({ message: "Not eligible for STK push", errorCode: "VALIDATION_FAILED" }),
      })
    );

    const result = await requestMerchantCollectionPush({
      merchantTransactionId: "mtx-2",
      msisdn: "254700000000",
      amount: 100,
    });

    expect(result).toEqual({
      ok: false,
      status: 422,
      code: "VALIDATION_FAILED",
      message: "Not eligible for STK push",
    });
  });
});

describe("listMerchantCollections", () => {
  it("asks for the requested status and one page, 0-based for collection-service", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    const result = await listMerchantCollections({
      status: "ALLOCATED",
      providerTransactionId: "",
      page: 2,
      size: 10,
    });

    expect(result).toMatchObject({ ok: true, data: { totalRecords: 1 } });
    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/payments/c2b",
        query: {
          status: "ALLOCATED",
          providerTransactionId: undefined,
          msisdn: undefined,
          page: 1,
          size: 10,
        },
      }),
      expect.anything()
    );
  });

  it("asks collection-service for the chosen provider transaction ID", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    await listMerchantCollections({
      status: "",
      providerTransactionId: "ptx-1",
      page: 1,
      size: 10,
    });

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          providerTransactionId: "ptx-1",
          msisdn: undefined,
          page: 0,
          size: 10,
        },
      }),
      expect.anything()
    );
  });

  it("asks collection-service for the chosen page size", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    await listMerchantCollections({ status: "", providerTransactionId: "", page: 1, size: 25 });

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          providerTransactionId: undefined,
          msisdn: undefined,
          page: 0,
          size: 25,
        },
      }),
      expect.anything()
    );
  });

  it("omits status from the query when none is chosen", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    await listMerchantCollections({ status: "", providerTransactionId: "", page: 1, size: 10 });

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        query: {
          status: undefined,
          providerTransactionId: undefined,
          msisdn: undefined,
          page: 0,
          size: 10,
        },
      }),
      expect.anything()
    );
  });
});

describe("searchMerchantCollectionsByPhone", () => {
  it("asks collection-service for the given msisdn, never from the URL query model", async () => {
    mocks.collectionRequest = answering(collectionPageBody);

    await searchMerchantCollectionsByPhone("254712345678", {
      status: "",
      providerTransactionId: "",
      page: 1,
      size: 10,
    });

    expect(mocks.collectionRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/payments/c2b",
        query: {
          status: undefined,
          providerTransactionId: undefined,
          msisdn: "254712345678",
          page: 0,
          size: 10,
        },
      }),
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

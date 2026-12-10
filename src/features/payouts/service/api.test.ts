import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { createPayoutLookupApi } from "./api";
import { defaultChargeQuery, defaultPayoutQuery } from "./model";

const payout = {
  payoutId: "7d0c",
  status: "SUCCESS",
  merchantTransactionId: "pm-1",
  merchantTradingName: "Acme",
  serviceCode: "MOBILE_MONEY",
  payoutAccountIdentifier: "600111",
  providerName: "Safaricom",
  phone: "254700000001",
  amount: "100.00",
  currency: "KES",
  createdAt: "2026-11-30T09:00:00",
  extra: "kept in the raw record",
};

function clientAnswering(body: unknown) {
  const request = vi.fn(async (_req: unknown, schema: { parse: (v: unknown) => unknown }) =>
    schema.parse(body)
  );
  return { client: { request } as unknown as ApiClient, request };
}

const opsRow = {
  payoutId: "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11",
  merchantId: 1042,
  merchantTradingName: "Acme",
  merchantCode: "ACME",
  serviceCode: "MOBILE_MONEY",
  merchantTransactionReference: "pm-1",
  destinationType: "MOBILE_MONEY",
  destinationAccount: "254700000001",
  payoutAccountIdentifier: "600111",
  payoutAccountName: "Acme B2C",
  providerCode: "MPESA",
  providerName: "Safaricom",
  amount: "100.00",
  currency: "KES",
  customerCharges: "0.00",
  merchantCharges: "12.50",
  providerRequestId: "AG_1",
  providerTransactionId: "SKD1",
  submittedAt: "2026-12-07T09:30:00",
  completedAt: null,
  status: "SUBMITTED",
  statusDescription: "Awaiting provider result",
  payoutType: "PAYOUT",
};

const opsPage = (content: unknown[], extra: Record<string, unknown> = {}) => ({
  success: true,
  resultCode: 200,
  payload: { content, page: 0, size: 10, totalElements: content.length, totalPages: 1, ...extra },
});

describe("payout lookups", () => {
  it("lists payouts across merchants from /ops/payouts, with the service's own params", async () => {
    const { client, request } = clientAnswering(opsPage([opsRow]));
    await createPayoutLookupApi(client, "t").list({
      ...defaultPayoutQuery(),
      status: "SUCCESS",
      payoutType: "REFUND",
      merchantId: "1042",
      merchantTransactionId: "pm-1",
      fromDay: "2026-11-01",
      toDay: "2026-11-30",
      page: 2,
    });
    expect(request.mock.calls[0][0]).toMatchObject({
      method: "GET",
      path: "/ops/payouts",
      routeTemplate: "/ops/payouts",
      query: {
        status: "SUCCESS",
        payoutType: "REFUND",
        merchantId: "1042",
        merchantTransactionReference: "pm-1",
        // EAT days, sent as they are: the service bounds them in Nairobi time.
        submittedFrom: "2026-11-01",
        submittedTo: "2026-11-30",
        page: 1,
        size: 10,
      },
    });
  });

  it("shows a mobile recipient's full number, with their name and the row's times", async () => {
    const { client } = clientAnswering(
      opsPage([
        {
          ...opsRow,
          recipientName: "Faith Wanjiku",
          createdAt: "2026-12-07T09:29:58",
          updatedAt: "2026-12-07T09:31:00",
        },
      ])
    );
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records[0]).toMatchObject({
      merchantTransactionId: "pm-1",
      recipient: "254700000001",
      recipientName: "Faith Wanjiku",
      payoutType: "PAYOUT",
      merchantCharges: "12.50",
      providerCode: "MPESA",
      createdAt: "2026-12-07T09:29:58",
      submittedAt: "2026-12-07T09:30:00",
      updatedAt: "2026-12-07T09:31:00",
    });
  });

  it("still masks a bank account paid before the row leaves the server (rule 2)", async () => {
    const { client } = clientAnswering(
      opsPage([{ ...opsRow, destinationType: "BANK_ACCOUNT", destinationAccount: "0123456789012" }])
    );
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records[0].recipient).toBe("0123••••••012");
    expect(JSON.stringify(read.ok && read.data)).not.toContain("0123456789012");
  });

  it("leaves a paybill or till paid whole, like Collections shows a paybill's shortcode", async () => {
    const { client } = clientAnswering(
      opsPage([{ ...opsRow, destinationType: "PAYBILL", destinationAccount: "400200" }])
    );
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records[0].recipient).toBe("400200");

    const till = clientAnswering(
      opsPage([{ ...opsRow, destinationType: "TILL", destinationAccount: "123456" }])
    );
    const tillRead = await createPayoutLookupApi(till.client, "t").list(defaultPayoutQuery());
    expect(tillRead.ok && tillRead.data.records[0].recipient).toBe("123456");
  });

  it("leaves Created empty rather than borrowing the submitted time", async () => {
    const { client } = clientAnswering(opsPage([opsRow]));
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records[0]).toMatchObject({
      createdAt: null,
      updatedAt: null,
      submittedAt: "2026-12-07T09:30:00",
    });
  });

  it("reads payouts made: only those paid, whatever status the query names", async () => {
    const { client, request } = clientAnswering(opsPage([{ ...opsRow, status: "SUCCESS" }]));
    await createPayoutLookupApi(client, "t").made({
      ...defaultPayoutQuery(),
      status: "FAILED",
      fromDay: "2026-12-01",
      toDay: "2026-12-07",
    });
    expect(request.mock.calls[0][0]).toMatchObject({
      routeTemplate: "/ops/payouts",
      // By the day the money left: a payout submitted at 23:58 and paid at 00:01 is the next day's.
      query: { status: "SUCCESS", completedFrom: "2026-12-01", completedTo: "2026-12-07" },
    });
    expect((request.mock.calls[0][0] as { query: object }).query).not.toHaveProperty(
      "submittedFrom"
    );
  });

  it("keeps the provider's references on each row", async () => {
    const { client } = clientAnswering(opsPage([opsRow]));
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records[0]).toMatchObject({
      providerRequestId: "AG_1",
      providerTransactionId: "SKD1",
    });
  });

  it("reads the made report's totals per currency when the service sends them", async () => {
    const { client } = clientAnswering(
      opsPage([opsRow], {
        totals: [
          {
            currency: "KES",
            totalAmount: "90071992547409931.25",
            customerCharges: "0.00",
            merchantCharges: "12.50",
          },
        ],
      })
    );
    const read = await createPayoutLookupApi(client, "t").made(defaultPayoutQuery());
    expect(read.ok && read.data.totals).toEqual([
      {
        currency: "KES",
        amount: "90071992547409931.25",
        customerCharges: "0.00",
        merchantCharges: "12.50",
      },
    ]);
  });

  it("says the totals are unknown, not zero, while the service sends none", async () => {
    const { client } = clientAnswering(opsPage([opsRow]));
    const read = await createPayoutLookupApi(client, "t").made(defaultPayoutQuery());
    expect(read.ok && read.data.totals).toBeNull();
  });

  it("reads payout-service's page shape (`page` from 0) into 1-based pages", async () => {
    const { client } = clientAnswering(
      opsPage([opsRow], { page: 2, totalElements: 31, totalPages: 4 })
    );
    const read = await createPayoutLookupApi(client, "t").list({
      ...defaultPayoutQuery(),
      page: 3,
    });
    expect(read.ok && read.data).toMatchObject({ page: 3, size: 10, total: 31 });
  });

  it("counts with a one-row read of the same filters", async () => {
    const { client, request } = clientAnswering(opsPage([], { totalElements: 7 }));
    const read = await createPayoutLookupApi(client, "t").count(defaultPayoutQuery(), "FAILED");
    expect(read).toEqual({ ok: true, data: 7 });
    expect(request.mock.calls[0][0]).toMatchObject({
      routeTemplate: "/ops/payouts",
      query: { status: "FAILED", page: 0, size: 1 },
    });
  });

  it("reads the charge report with its totals over every matching row", async () => {
    const { client, request } = clientAnswering(
      opsPage(
        [
          {
            payoutPublicId: opsRow.payoutId,
            merchantTransactionReference: "pm-1",
            payoutStatus: "SUCCESS",
            merchantTradingName: "Acme",
            merchantCode: "ACME",
            serviceCode: "MOBILE_MONEY",
            chargeTypeCode: "B2C_FEE",
            chargeTypeName: null,
            feePlanCode: null,
            feePlanName: null,
            paidBy: "MERCHANT",
            baseAmount: "100.00",
            amount: "12.50",
            payeeRef: null,
            ledgerAccountCode: "FEE_REVENUE",
            currency: "KES",
            createdAt: "2026-12-07T09:30:00",
          },
        ],
        {
          totalElements: 41,
          totals: [
            { currency: "KES", totalAmount: "512.50" },
            { currency: "USD", totalAmount: "3.00" },
          ],
        }
      )
    );
    const read = await createPayoutLookupApi(client, "t").charges({
      ...defaultChargeQuery(),
      paidBy: "MERCHANT",
      merchantId: "1042",
      fromDay: "2026-12-01",
      toDay: "2026-12-07",
    });
    expect(request.mock.calls[0][0]).toMatchObject({
      path: "/ops/payouts/charges",
      query: {
        paidBy: "MERCHANT",
        merchantId: "1042",
        createdFrom: "2026-12-01",
        createdTo: "2026-12-07",
        page: 0,
        size: 10,
      },
    });
    expect(read.ok && read.data.totals).toEqual([
      { currency: "KES", amount: "512.50" },
      { currency: "USD", amount: "3.00" },
    ]);
    expect(read.ok && read.data.page).toMatchObject({ page: 1, total: 41 });
    expect(read.ok && read.data.page.records[0]).toMatchObject({
      chargeTypeName: null,
      amount: "12.50",
      paidBy: "MERCHANT",
    });
  });

  it("keeps the phone whole in the raw response, and masks bank accounts there", async () => {
    const { client, request } = clientAnswering({
      success: true,
      payload: { ...payout, accountNumber: "0123456789012" },
    });
    const read = await createPayoutLookupApi(client, "t").payout("7d0c");
    expect(read.ok && read.data.body).toContain("254700000001");
    expect(read.ok && read.data.body).toContain("0123••••••012");
    expect(read.ok && read.data.body).not.toContain("0123456789012");
    // The cross-merchant ops read: `/payout/**` answers only Finance.
    expect(request.mock.calls[0][0]).toMatchObject({
      path: "/ops/payouts/7d0c",
      routeTemplate: "/ops/payouts/:payoutId",
    });
  });

  it("reads a payout's attempts, charges and callbacks from the ops routes' envelope", async () => {
    const { client, request } = clientAnswering({ success: true, payload: [{ attemptNumber: 1 }] });
    const api = createPayoutLookupApi(client, "t");
    const reads = [
      await api.attempts("7d0c"),
      await api.payoutCharges("7d0c"),
      await api.callbacks("7d0c"),
    ];
    expect(reads.every((read) => read.ok && read.data[0].attemptNumber === 1)).toBe(true);
    expect(request.mock.calls.map(([call]) => (call as { path: string }).path)).toEqual([
      "/ops/payouts/7d0c/attempts",
      "/ops/payouts/7d0c/charges",
      "/ops/payouts/7d0c/callbacks",
    ]);
  });

  it("reads a merchant's payout accounts by merchant id, from the envelope", async () => {
    const { client, request } = clientAnswering({
      success: true,
      payload: [{ identifier: "600111", accountType: "B2C_SHORTCODE", providerCode: "SAF_KE" }],
    });
    const read = await createPayoutLookupApi(client, "t").accounts(5);
    expect(request.mock.calls[0][0]).toMatchObject({
      path: "/ops/payouts/accounts",
      routeTemplate: "/ops/payouts/accounts",
      query: { merchantId: 5 },
    });
    expect(read.ok && read.data).toEqual([
      { identifier: "600111", accountType: "B2C_SHORTCODE", providerCode: "SAF_KE" },
    ]);
  });

  it("reads the system merchant's accounts with their provider and unmasked identifier", async () => {
    const { client, request } = clientAnswering({
      success: true,
      payload: [
        {
          payoutAccountId: 31,
          accountType: "B2C_SHORTCODE",
          identifier: "600111",
          name: "Refund shortcode",
          currencyCode: "KES",
          providerCode: "SAF_KE",
          providerName: "Safaricom",
          accountStatus: "ACTIVE",
          assignmentStatus: "ACTIVE",
        },
      ],
    });
    const read = await createPayoutLookupApi(client, "t").systemAccounts();
    expect(request.mock.calls[0][0]).toMatchObject({
      path: "/ops/payouts/accounts/system",
      routeTemplate: "/ops/payouts/accounts/system",
    });
    expect(read.ok && read.data).toEqual([
      {
        payoutAccountId: 31,
        identifier: "600111",
        name: "Refund shortcode",
        currencyCode: "KES",
        providerCode: "SAF_KE",
        accountStatus: "ACTIVE",
        assignmentStatus: "ACTIVE",
      },
    ]);
  });

  it("reads the ops worklist from its envelope", async () => {
    const { client, request } = clientAnswering({
      success: true,
      payload: { content: [{ ...payout, status: "UNKNOWN" }], totalElements: 1 },
    });
    const read = await createPayoutLookupApi(client, "t").unknown(1, 25);
    expect(read.ok && read.data.records[0].status).toBe("UNKNOWN");
    expect(request.mock.calls[0][0]).toMatchObject({ query: { page: 0, size: 25 } });
  });

  describe("the overview's dashboard", () => {
    const kes = (amount: string, count = 1) => ({ currency: "KES", count, amount });
    const figures = {
      paidOut: [{ ...kes("6400.00", 5), feeAmount: "25.00" }],
      successRate: { success: 5, ended: 6, rateBps: 8333 },
      completionSeconds: { count: 5, p50: 40, p95: 90 },
    };
    const payload = {
      ...figures,
      payouts: { total: 6, byStatus: { SUCCESS: 5, FAILED: 1 } },
      providerSuccess: [
        {
          provider: { id: 1, code: "MPESA", name: "Safaricom M-Pesa" },
          success: 5,
          failed: 1,
          returned: 0,
          unknown: 0,
          successRateBps: 8333,
        },
      ],
      failureCodes: [{ failureCode: "UNSPECIFIED", count: 1 }],
      topMerchants: [{ merchantId: 7, merchantName: "Acme", ...kes("9007199254740993.01", 5) }],
      series: {
        unit: "hour",
        buckets: [
          { start: "2026-12-08T00:00:00+03:00", paid: [kes("10.00")], successRateBps: 10000 },
        ],
      },
      previous: {
        ...figures,
        fromDay: "2026-12-07",
        toDay: "2026-12-07",
        series: { unit: "hour", buckets: [{ start: "2026-12-07T00:00:00+03:00", paid: [] }] },
      },
    };

    it("asks for the period's EAT days and keeps every amount exact", async () => {
      const { client, request } = clientAnswering({ payload });
      const read = await createPayoutLookupApi(client, "t").dashboard(
        "2026-12-01",
        "2026-12-01",
        new Date("2026-12-08T10:00:00Z")
      );
      expect((request.mock.calls[0][0] as { path: string; query: object }).path).toBe(
        "/ops/payouts/dashboard"
      );
      expect((request.mock.calls[0][0] as { query: object }).query).toEqual({
        fromDay: "2026-12-01",
        toDay: "2026-12-01",
      });
      if (!read.ok) throw new Error("read failed");
      expect(read.data.paidOut).toEqual([{ ...kes("6400.00", 5), feeAmount: "25.00" }]);
      expect(read.data.topMerchants[0].amount).toBe("9007199254740993.01");
      expect(read.data.failureCodes).toEqual([{ failureCode: "UNSPECIFIED", count: 1 }]);
      // payout-service has no rails; the overview counts destination types instead.
      expect(read.data.payouts.byRail).toBeUndefined();
      expect(read.data.series.buckets[0].start).toBe("2026-12-07T21:00:00.000Z");
    });

    it("gives the previous period as instants: whole when this period is over", async () => {
      const { client } = clientAnswering({ payload });
      const read = await createPayoutLookupApi(client, "t").dashboard(
        "2026-12-01",
        "2026-12-01",
        new Date("2026-12-08T10:00:00Z")
      );
      if (!read.ok) throw new Error("read failed");
      expect(read.data.previous.from).toBe("2026-12-06T21:00:00.000Z");
      expect(read.data.previous.to).toBe("2026-12-07T21:00:00.000Z");
    });

    it("cuts the previous period at the time elapsed while this one runs", async () => {
      const { client } = clientAnswering({ payload });
      // 13:00 EAT on 8 Dec: yesterday is compared until 13:00 too.
      const read = await createPayoutLookupApi(client, "t").dashboard(
        "2026-12-08",
        "2026-12-08",
        new Date("2026-12-08T10:00:00Z")
      );
      if (!read.ok) throw new Error("read failed");
      expect(read.data.previous.to).toBe("2026-12-07T10:00:00.000Z");
    });

    it("refuses an amount that isn't an exact decimal string", async () => {
      const { client } = clientAnswering({
        payload: { ...payload, paidOut: [{ ...kes("6400.00"), feeAmount: 25.5 }] },
      });
      const read = await createPayoutLookupApi(client, "t").dashboard("2026-12-08", "2026-12-08");
      expect(read.ok).toBe(false);
    });
  });

  it("returns what the service answered when a read fails", async () => {
    const client = {
      request: vi.fn(async () => {
        throw new ApiTransportError("http", "Payout not found", 404);
      }),
    } as unknown as ApiClient;
    const read = await createPayoutLookupApi(client, "t").attempts("x");
    expect(read).toMatchObject({ ok: false, error: { status: 404, message: "Payout not found" } });
  });
});

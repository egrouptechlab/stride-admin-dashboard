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
  destinationType: "MOBILE",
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

  it("masks the account paid before the row leaves the server (rule 2)", async () => {
    const { client } = clientAnswering(opsPage([opsRow]));
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records[0]).toMatchObject({
      merchantTransactionId: "pm-1",
      recipient: "2547•••••001",
      payoutType: "PAYOUT",
      merchantCharges: "12.50",
      providerCode: "MPESA",
    });
    expect(JSON.stringify(read.ok && read.data)).not.toContain("254700000001");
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
        size: 25,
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

  it("masks the raw response too", async () => {
    const { client } = clientAnswering(payout);
    const read = await createPayoutLookupApi(client, "t").payout("7d0c");
    expect(read.ok && read.data.body).toContain("2547•••••001");
    expect(read.ok && read.data.body).not.toContain("254700000001");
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

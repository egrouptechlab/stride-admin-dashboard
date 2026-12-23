import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { createFinanceReportsApi } from "./api";
import { defaultHoldsQuery } from "./model";

/** A client that answers every request with `payload` and records what was asked. */
function fakeClient(payload: unknown) {
  const request = vi.fn(async (_request: unknown, schema: { parse: (value: unknown) => unknown }) =>
    schema.parse({ resultCode: 200, success: true, message: "OK", payload })
  );
  return { client: { request } as unknown as ApiClient, request };
}

const holdsPayload = {
  page: {
    records: [
      {
        payoutHoldId: 9,
        holdKind: "MERCHANT_PAYOUT",
        payoutPublicId: "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11",
        organisationId: null,
        payoutMerchantId: null,
        payoutAccountId: 3,
        currency: "KES",
        amount: "90071992547409931.25",
        status: "ACTIVE",
        forwardStatus: null,
        forwardTries: 0,
        createdAt: "2026-12-07T08:00:00Z",
        closedAt: null,
        reserveEntryId: 41,
        closingEntryId: null,
        receiptId: null,
        caseId: null,
        collectionAccountId: null,
        payoutType: null,
        reversalFailureCode: null,
        reversalResultSentAt: null,
      },
    ],
    pageNumber: 0,
    pageSize: 25,
    totalRecords: 1,
    totalPages: 1,
  },
  totalsByStatus: { ACTIVE: 1 },
  amountByCurrency: [{ currency: "KES", amount: "90071992547409931.25" }],
};

describe("finance reports api", () => {
  it("asks for holds with the service's own params: page from 0, EAT days as UTC", async () => {
    const { client, request } = fakeClient(holdsPayload);
    await createFinanceReportsApi(client, "token").holds({
      ...defaultHoldsQuery(),
      page: 2,
      fromDay: "2026-12-01",
      toDay: "2026-12-07",
    });
    expect(request.mock.calls[0][0]).toMatchObject({
      method: "GET",
      path: "/reports/holds",
      routeTemplate: "/reports/holds",
      query: {
        page: "1",
        size: "10",
        status: "ACTIVE",
        from: "2026-11-30T21:00:00.000Z",
        to: "2026-12-07T21:00:00.000Z",
      },
    });
  });

  it("keeps amounts exact and a null organisation null", async () => {
    const { client } = fakeClient(holdsPayload);
    const result = await createFinanceReportsApi(client, "token").holds(defaultHoldsQuery());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [hold] = result.data.page.records;
    expect(hold.amount).toBe("90071992547409931.25");
    expect(hold.organisationId).toBeNull();
    expect(result.data.amountByCurrency[0].amount).toBe("90071992547409931.25");
  });

  it("reads a hold's merchant and account names, and leaves them null when finance-service sends none", async () => {
    const [older] = holdsPayload.page.records;
    const named = {
      ...older,
      organisationId: 900001,
      merchantName: "Acme Stores",
      payoutAccountName: "Acme B2C",
      paybillShortcode: "600123",
    };
    const { client } = fakeClient({
      ...holdsPayload,
      page: { ...holdsPayload.page, records: [named, older] },
    });
    const result = await createFinanceReportsApi(client, "token").holds(defaultHoldsQuery());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [withNames, withoutNames] = result.data.page.records;
    expect(withNames).toMatchObject({
      merchantName: "Acme Stores",
      payoutAccountName: "Acme B2C",
      paybillShortcode: "600123",
    });
    expect(withoutNames.merchantName).toBeNull();
    expect(withoutNames.payoutAccountName).toBeNull();
  });

  it("keeps a finding's missing figures null, never a made-up zero", async () => {
    const { client } = fakeClient({
      records: [
        {
          findingId: 1,
          accountId: 5,
          rule: "NO_PROVIDER_BALANCE",
          status: "OPEN",
          firstSeenAt: "2026-12-06T10:00:00Z",
          lastSeenAt: "2026-12-07T10:00:00Z",
          resolvedAt: null,
          providerBalance: null,
          ledgerBalance: null,
          difference: null,
          providerBalanceAt: null,
        },
      ],
      pageNumber: 0,
      pageSize: 25,
      totalRecords: 1,
      totalPages: 1,
    });
    const result = await createFinanceReportsApi(client, "token").findings({
      page: 1,
      pageSize: 25,
      status: "OPEN",
      rule: "",
      accountId: "",
    });
    expect(result.ok && result.data.records[0]).toMatchObject({
      providerBalance: null,
      ledgerBalance: null,
      difference: null,
    });
  });

  it("reads controls from a Finance without the reserved check as having no reserved mismatches", async () => {
    const { client } = fakeClient({
      healthy: true,
      checkedAt: "x",
      trialBalance: [],
      unbalancedEntries: [],
      balanceMismatches: [],
    });
    const result = await createFinanceReportsApi(client, "token").controls();
    expect(result.ok && result.data.reservedMismatches).toEqual([]);
  });

  it("refuses an amount sent as a rounded number rather than showing it", async () => {
    const { client } = fakeClient({
      healthy: true,
      checkedAt: "x",
      trialBalance: [{ currency: "KES", debitSide: 1.1, creditSide: "1.10", difference: "0.00" }],
      unbalancedEntries: [],
      balanceMismatches: [],
    });
    const result = await createFinanceReportsApi(client, "token").controls();
    expect(result.ok).toBe(false);
  });

  it("returns the service's status and words when a report fails", async () => {
    const client = {
      request: vi.fn(async () => {
        throw new ApiTransportError("http", "Invalid X-Dashboard-Api-Key. (UNAUTHORIZED)", 401, {
          body: '{"errorCode":"UNAUTHORIZED"}',
        });
      }),
    } as unknown as ApiClient;
    const result = await createFinanceReportsApi(client, "token").float();
    expect(result).toEqual({
      ok: false,
      error: {
        endpoint: "GET /reports/float",
        status: 401,
        message: "Invalid X-Dashboard-Api-Key. (UNAUTHORIZED)",
        body: '{"errorCode":"UNAUTHORIZED"}',
      },
    });
  });
});

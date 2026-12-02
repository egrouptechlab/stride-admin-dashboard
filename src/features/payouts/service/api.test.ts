import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { createPayoutLookupApi } from "./api";
import { defaultPayoutQuery } from "./model";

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

describe("payout lookups", () => {
  it("reads a paybill payout's bill reference under either of the service's names", async () => {
    const { client } = clientAnswering({
      content: [
        { ...payout, merchantBillRef: "INV-1" },
        { ...payout, payoutId: "7d0d", businessAccountRef: "ACC-2" },
        { ...payout, payoutId: "7d0e" },
      ],
      page: 0,
      size: 10,
      totalElements: 3,
    });
    const read = await createPayoutLookupApi(client, "t").list(defaultPayoutQuery());
    expect(read.ok && read.data.records.map((row) => row.merchantBillRef)).toEqual([
      "INV-1",
      "ACC-2",
      null,
    ]);
  });

  it("reads payout-service's own page shape (`page` from 0, as the sandbox sends it)", async () => {
    const { client } = clientAnswering({
      content: [payout],
      page: 2,
      size: 10,
      totalElements: 31,
      totalPages: 4,
    });
    const read = await createPayoutLookupApi(client, "t").list({
      ...defaultPayoutQuery(),
      page: 3,
      size: 10,
    });
    expect(read.ok && read.data).toMatchObject({ page: 3, size: 10, total: 31 });
  });

  it("reads a Spring page into 1-based pages with the recipient masked", async () => {
    const { client, request } = clientAnswering({
      content: [payout],
      totalElements: 41,
      number: 1,
      size: 10,
    });
    const read = await createPayoutLookupApi(client, "t").list({
      ...defaultPayoutQuery(),
      status: "SUCCESS",
      fromDay: "2026-11-01",
      page: 2,
    });
    expect(read.ok && read.data).toMatchObject({ page: 2, size: 10, total: 41 });
    expect(read.ok && read.data.records[0]).toMatchObject({
      payoutId: "7d0c",
      recipient: "2547•••••001",
      submittedAt: "2026-11-30T09:00:00",
    });
    expect(request.mock.calls[0][0]).toMatchObject({
      routeTemplate: "/payout",
      query: { status: "SUCCESS", submittedFrom: "2026-11-01", page: 1, size: 10 },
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

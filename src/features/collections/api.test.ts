import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { createCollectionsApi } from "./api";

function clientReplying(data: unknown, resultCode = 200) {
  const request = vi.fn(async () => ({
    resultCode,
    success: resultCode < 400,
    message: resultCode < 400 ? "OK" : "Not found",
    data,
  }));
  return { client: { request } as unknown as ApiClient, request };
}

// Lists carry the BFF's totals for the stat tiles (contract → Collections) and their money cards
// (contract → Lists → Money cards).
const emptyPage = {
  items: [],
  page: 1,
  pageSize: 25,
  totalItems: 0,
  totalPages: 0,
  totals: {},
  unposted: 0,
  money: { requested: [], paid: [], received: [], unposted: [] },
};
const sentQuery = (request: ReturnType<typeof vi.fn>) =>
  (request.mock.calls[0] as unknown as [{ query: Record<string, unknown> }])[0].query;

const paymentRow = {
  public_id: "p-1",
  provider_transaction_id: "SJK3L9XQ2P",
  paybill: { id: 1, shortcode: "400200", name: "Stride Pay Collections" },
  request: null,
  reference_code: null,
  source: "PUSH",
  merchant_id: 1,
  merchant_name: "Acme",
  merchant_service_id: 1,
  service_code: "ACME_SHOP",
  allocation_method: "PUSH",
  merchant_bill_ref: null,
  amount: "9007199254740993",
  fee_amount: "150",
  net_amount: "9007199254740843",
  currency: "KES",
  status: "ALLOCATED",
  status_description: null,
  received_at: "2026-11-10T07:13:04Z",
  allocated_at: "2026-11-10T07:13:04Z",
  ledger_entry_id: null,
  ledger_posted_at: null,
};

describe("collections API (contract → Collections)", () => {
  it("sends EAT days as UTC instants and the posted filter as true or false", async () => {
    const { client, request } = clientReplying(emptyPage);
    await createCollectionsApi(client, "t").payments({
      fromDay: "2026-11-01",
      toDay: "2026-11-11",
      posted: "no",
      source: "C2B",
    });
    expect(sentQuery(request)).toMatchObject({
      from: "2026-10-31T21:00:00.000Z",
      to: "2026-11-11T21:00:00.000Z",
      posted: "false",
      source: "C2B",
    });
  });

  it("drops empty filters rather than sending them", async () => {
    const { client, request } = clientReplying(emptyPage);
    await createCollectionsApi(client, "t").requests({ status: "", search: "  " });
    expect(sentQuery(request)).toEqual({ page: 1, pageSize: 10 });
  });

  it("keeps money exactly as the BFF sent it, beyond 2^53", async () => {
    const { client } = clientReplying({ ...emptyPage, items: [paymentRow], totalItems: 1 });
    const page = await createCollectionsApi(client, "t").payments({});
    expect(page.items[0]).toMatchObject({
      amount: "9007199254740993",
      netAmount: "9007199254740843",
      ledgerEntryId: null,
    });
  });

  it("maps the payer's number, the provider and the fee split as sent", async () => {
    const row = {
      public_id: "r-1",
      merchant_id: 1,
      merchant_name: "Acme",
      merchant_service_id: 1,
      service_code: "ACME_SHOP",
      merchant_transaction_id: "INV-1",
      reference_code: null,
      payer_msisdn: "254722334455",
      payer_msisdn_masked: "••••••4455",
      amount: "12500",
      fee_amount: "150",
      provider_charge: "90",
      psp_commission: "60",
      fee_paid_by_customer: false,
      customer_amount: "12500",
      currency: "KES",
      payment_mode: "STK_PUSH",
      paybill: { id: 1, shortcode: "400200", name: "Stride Pay" },
      provider: { code: "SAFKE", name: "Safaricom M-Pesa" },
      status: "SUCCESS",
      status_description: null,
      expires_at: null,
      created_at: "2026-11-10T07:12:00Z",
    };
    const { client } = clientReplying({ ...emptyPage, items: [row], totalItems: 1 });
    const page = await createCollectionsApi(client, "t").requests({});
    expect(page.items[0]).toMatchObject({
      payerNumber: "254722334455",
      provider: { code: "SAFKE", name: "Safaricom M-Pesa" },
      providerCharge: "90",
      pspCommission: "60",
    });
    const bad = { ...row, payer_msisdn: "0722 334 455" };
    const reply = clientReplying({ ...emptyPage, items: [bad], totalItems: 1 });
    await expect(createCollectionsApi(reply.client, "t").requests({})).rejects.toThrow();
  });

  it("refuses a payer field that isn't masked, so a raw number never reaches a screen", async () => {
    const leaked = {
      public_id: "r-1",
      merchant_id: 1,
      merchant_name: "Acme",
      merchant_service_id: 1,
      service_code: "ACME_SHOP",
      merchant_transaction_id: "INV-1",
      reference_code: null,
      payer_msisdn_masked: "254722334455",
      amount: "100",
      fee_amount: "0",
      fee_paid_by_customer: false,
      customer_amount: "100",
      currency: "KES",
      payment_mode: "STK_PUSH",
      paybill: { id: 1, shortcode: "400200", name: "Stride Pay" },
      status: "SUCCESS",
      status_description: null,
      expires_at: null,
      created_at: "2026-11-10T07:12:00Z",
    };
    const { client } = clientReplying({ ...emptyPage, items: [leaked], totalItems: 1 });
    await expect(createCollectionsApi(client, "t").requests({})).rejects.toThrow();
  });

  it("looks a reference up within its paybill, by its digits", async () => {
    const { client, request } = clientReplying(null, 404);
    expect(await createCollectionsApi(client, "t").reference(2, "482913859")).toBeNull();
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/collections/paybills/2/references/482913859",
        routeTemplate: "/collections/paybills/:id/references/:code",
      }),
      expect.anything()
    );
  });

  it("gives null for a missing record but throws on any other failure", async () => {
    expect(
      await createCollectionsApi(clientReplying(null, 404).client, "t").payment("x")
    ).toBeNull();
    await expect(
      createCollectionsApi(clientReplying(null, 500).client, "t").payment("x")
    ).rejects.toThrow();
  });

  it("encodes a public id so it can't change the path", async () => {
    const { client, request } = clientReplying(null, 404);
    await createCollectionsApi(client, "t").request("../payments");
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/collections/requests/..%2Fpayments" }),
      expect.anything()
    );
  });
});

describe("server sorting and totals (CREAW lists)", () => {
  it("sends a column's sort as the API's field and direction", async () => {
    const { client, request } = clientReplying({ ...emptyPage, totals: {}, unposted: 0 });
    await createCollectionsApi(client, "t").payments({ sort: { by: "amount", order: "asc" } });
    expect(sentQuery(request)).toMatchObject({ sort: "amount:asc" });
  });

  it("passes the BFF's totals through for the stat tiles", async () => {
    const { client } = clientReplying({
      ...emptyPage,
      totals: { ALLOCATED: 4, SUSPENSE: 2 },
      unposted: 1,
    });
    expect(await createCollectionsApi(client, "t").payments({})).toMatchObject({
      totals: { ALLOCATED: 4, SUSPENSE: 2 },
      unposted: 1,
    });
  });

  it("passes the money cards through exactly, and refuses a sum with cents", async () => {
    const received = [{ currency: "KES", count: 2, amount: "9007199254740993", fee_amount: "30" }];
    const { client } = clientReplying({ ...emptyPage, money: { received, unposted: [] } });
    expect((await createCollectionsApi(client, "t").payments({})).money).toEqual({
      received: [{ currency: "KES", count: 2, amount: "9007199254740993", feeAmount: "30" }],
      unposted: [],
    });
    const bad = clientReplying({
      ...emptyPage,
      money: { received: [{ ...received[0], amount: "12.50" }], unposted: [] },
    });
    await expect(createCollectionsApi(bad.client, "t").payments({})).rejects.toThrow();
  });
});

describe("received payment rows", () => {
  it("map the payment request and reference code", async () => {
    const withRequest = {
      ...paymentRow,
      request: { public_id: "r-1", merchant_transaction_id: "INV-1" },
      reference_code: "482913859",
    };
    const { client } = clientReplying({ ...emptyPage, items: [withRequest], totalItems: 1 });
    expect((await createCollectionsApi(client, "t").payments({})).items[0]).toMatchObject({
      request: { publicId: "r-1", merchantTransactionId: "INV-1" },
      referenceCode: "482913859",
    });
  });
});

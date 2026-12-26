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

/** A minimally valid `requestDetail` row: `requestRow` plus the detail-only fields. */
function requestDetailRow(overrides: Record<string, unknown> = {}) {
  return {
    public_id: "r-1",
    merchant_id: 1,
    merchant_name: "Acme",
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
    description: null,
    fallback_message_ref: null,
    requested_by: { type: "STAFF", name: "Faith Njeri" },
    reference: null,
    attempts: [],
    received_payment: null,
    webhooks: [],
    ...overrides,
  };
}

/** A minimally valid `paymentDetail` row: `paymentRow` plus the detail-only fields. */
function paymentDetailRow(overrides: Record<string, unknown> = {}) {
  return {
    public_id: "p-1",
    provider_transaction_id: "SJK3L9XQ2P",
    paybill: { id: 1, shortcode: "400200", name: "Stride Pay Collections" },
    request: null,
    reference_code: null,
    source: "PUSH",
    merchant_id: 1,
    merchant_name: "Acme",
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
    messages: [],
    suspense_case: null,
    webhooks: [],
    ...overrides,
  };
}

describe("collections API (contract → Collections)", () => {
  it("keeps money exactly as collection-service sent it, beyond 2^53", async () => {
    const { client } = clientReplying(paymentDetailRow());
    const detail = await createCollectionsApi(client, "t").payment("p-1");
    expect(detail).toMatchObject({
      amount: "9007199254740993",
      netAmount: "9007199254740843",
      ledgerEntryId: null,
    });
  });

  it("maps the payer's number, the provider and the fee split as sent", async () => {
    const { client } = clientReplying(requestDetailRow());
    const detail = await createCollectionsApi(client, "t").request("r-1");
    expect(detail).toMatchObject({
      payerNumber: "254722334455",
      provider: { code: "SAFKE", name: "Safaricom M-Pesa" },
      providerCharge: "90",
      pspCommission: "60",
    });
    const bad = clientReplying(requestDetailRow({ payer_msisdn: "0722 334 455" }));
    await expect(createCollectionsApi(bad.client, "t").request("r-1")).rejects.toThrow();
  });

  it("refuses a payer field that isn't masked, so a raw number never reaches a screen", async () => {
    const leaked = requestDetailRow({ payer_msisdn_masked: "254722334455" });
    const { client } = clientReplying(leaked);
    await expect(createCollectionsApi(client, "t").request("r-1")).rejects.toThrow();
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

  it("maps the payment request link and reference code on a receipt", async () => {
    const withRequest = paymentDetailRow({
      request: { public_id: "r-1", merchant_transaction_id: "INV-1", status: "SUCCESS" },
      reference_code: "482913859",
    });
    const { client } = clientReplying(withRequest);
    const detail = await createCollectionsApi(client, "t").payment("p-1");
    expect(detail).toMatchObject({
      request: { publicId: "r-1", merchantTransactionId: "INV-1" },
      referenceCode: "482913859",
    });
  });
});

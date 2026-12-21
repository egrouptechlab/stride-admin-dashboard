import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import {
  approvePlatformPayment,
  listPlatformPayments,
  proposePlatformPayment,
  rejectPlatformPayment,
} from "./platform-payments-api";

function fakeClient(payload: unknown) {
  const request = vi.fn(async (_request: unknown, schema: { parse: (value: unknown) => unknown }) =>
    schema.parse({ resultCode: 200, success: true, message: "OK", payload })
  );
  return { client: { request } as unknown as ApiClient, request };
}

const view = {
  paymentId: "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11",
  reference: "ref-1",
  payeeName: "Acme Ltd",
  destinationType: "MPESA",
  phoneNumber: "254712345678",
  bankCode: null,
  bankAccountNumber: null,
  bankAccountName: null,
  shortCode: null,
  accountReference: null,
  payoutAccountId: 3,
  payoutAccountIdentifier: "600111",
  amount: "1500.00",
  currency: "KES",
  narration: "Invoice 7",
  invoiceReference: null,
  status: "PENDING_APPROVAL",
  proposedBy: 7,
  approvedBy: null,
  rejectedBy: null,
  rejectionReason: null,
  failureCode: null,
  createdAt: "2026-12-08T08:00:00",
};

describe("ops platform payments api", () => {
  it("lists a status, defaulting to payments waiting for approval", async () => {
    const { client, request } = fakeClient([view]);
    expect(await listPlatformPayments(client, 9)).toEqual({ ok: true, data: [view] });
    expect(request.mock.calls[0][0]).toMatchObject({
      method: "GET",
      routeTemplate: "/ops/platform-payments",
      query: { status: "PENDING_APPROVAL" },
      actorId: 9,
    });
    await listPlatformPayments(client, 9, "FAILED");
    expect(request.mock.calls[1][0]).toMatchObject({ query: { status: "FAILED" } });
  });

  it("proposes with the body as given and reads the view back", async () => {
    const { client, request } = fakeClient(view);
    const body = {
      reference: "ref-1",
      payeeName: "Acme Ltd",
      destinationType: "MPESA" as const,
      phoneNumber: "254712345678",
      payoutAccountId: 3,
      payoutAccountIdentifier: "600111",
      amount: 1500,
      currency: "KES" as const,
      narration: "Invoice 7",
    };
    expect(await proposePlatformPayment(client, 7, body)).toEqual({ ok: true, data: view });
    expect(request.mock.calls[0][0]).toMatchObject({
      method: "POST",
      path: "/ops/platform-payments",
      routeTemplate: "/ops/platform-payments",
      body,
      actorId: 7,
    });
  });

  it("approves with no body and reads the fee and total debit, null while nothing is held", async () => {
    const result = {
      paymentId: view.paymentId,
      status: "REFUSED",
      amount: "1500",
      providerFee: null,
      totalDebit: null,
      failureCode: "QUOTE_REFUSED",
    };
    const { client, request } = fakeClient(result);
    expect(await approvePlatformPayment(client, 9, view.paymentId)).toEqual({
      ok: true,
      data: result,
    });
    expect(request.mock.calls[0][0]).toMatchObject({
      path: `/ops/platform-payments/${view.paymentId}/approve`,
      routeTemplate: "/ops/platform-payments/:paymentId/approve",
      body: {},
    });
  });

  it("rejects with a reason", async () => {
    const { client, request } = fakeClient({ ...view, status: "REJECTED" });
    await rejectPlatformPayment(client, 9, view.paymentId, "Wrong platform");
    expect(request.mock.calls[0][0]).toMatchObject({
      path: `/ops/platform-payments/${view.paymentId}/reject`,
      routeTemplate: "/ops/platform-payments/:paymentId/reject",
      body: { reason: "Wrong platform" },
    });
  });
});

import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import { listPendingRefunds, proposeRefund } from "./refunds-api";

function fakeClient(payload: unknown) {
  const request = vi.fn(async (_request: unknown, schema: { parse: (value: unknown) => unknown }) =>
    schema.parse({ resultCode: 200, success: true, message: "OK", payload })
  );
  return { client: { request } as unknown as ApiClient, request };
}

const pending = {
  refundId: "6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11",
  receiptId: "7d0c2b1e-0d6f-4c2f-9d55-2f0a1d6c1b11",
  organisationId: 4,
  amount: "400.00",
  reason: "Paid twice",
  status: "PENDING_APPROVAL",
  proposedBy: 7,
  approvedBy: null,
  rejectedBy: null,
  rejectionReason: null,
  createdAt: "2026-12-08T08:00:00Z",
};

describe("ops refunds api", () => {
  it("parses a pending list, keeping the amount a string and allowing nulls", async () => {
    const { client, request } = fakeClient([pending]);
    const read = await listPendingRefunds(client, 9);
    expect(read).toEqual({ ok: true, data: [pending] });
    expect(request.mock.calls[0][0]).toMatchObject({
      method: "GET",
      routeTemplate: "/ops/refunds",
      query: { status: "PENDING_APPROVAL" },
      actorId: 9,
    });
  });

  it("carries a refusal's code and words from the error body", async () => {
    const request = vi.fn(async () => {
      throw new ApiTransportError("http", "finance-service refused (X)", 409, {
        body: JSON.stringify({
          resultCode: 409,
          errorCode: "REFUND_EXCEEDS_REFUNDABLE",
          message: "Too much",
        }),
      });
    });
    const result = await proposeRefund({ request } as unknown as ApiClient, 7, {
      receiptId: pending.receiptId,
      amount: "5000",
      reason: "x",
    });
    expect(result).toEqual({
      ok: false,
      status: 409,
      code: "REFUND_EXCEEDS_REFUNDABLE",
      message: "Too much",
    });
  });

  it("reports a failed queue read as an error, not an empty queue", async () => {
    const request = vi.fn(async () => {
      throw new ApiTransportError("http", "finance-service answered 503", 503);
    });
    const read = await listPendingRefunds({ request } as unknown as ApiClient, 9);
    expect(read).toMatchObject({ ok: false, error: { status: 503 } });
  });
});

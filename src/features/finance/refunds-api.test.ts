import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { ApiTransportError } from "@/lib/api/live-transport";
import {
  approveRefund,
  COULD_NOT_SAVE,
  FINANCE_NO_ANSWER,
  listPendingRefunds,
  proposeRefund,
} from "./refunds-api";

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
  failureCode: null,
  createdAt: "2026-12-08T08:00:00",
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

  it("asks for another status when one is given", async () => {
    const { client, request } = fakeClient([
      { ...pending, status: "FAILED", failureCode: "FORWARD_REFUSED" },
    ]);
    await listPendingRefunds(client, 9, "FAILED");
    expect(request.mock.calls[0][0]).toMatchObject({ query: { status: "FAILED" } });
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

  it("keeps a 2xx status out of a refusal even when Finance's reply is http", async () => {
    const request = vi.fn(async () => {
      throw new ApiTransportError("http", "finance-service answered 200", 200);
    });
    const result = await approveRefund({ request } as unknown as ApiClient, 9, pending.refundId);
    expect(result).toMatchObject({ ok: false, status: 502 });
  });

  describe("a call that got no answer from Finance", () => {
    afterEach(() => vi.restoreAllMocks());
    const cause = new TypeError("fetch failed");

    it.each([
      [
        "a timeout",
        new ApiTransportError("timeout", "No answer from finance-service within 10000 ms"),
        504,
        FINANCE_NO_ANSWER,
      ],
      [
        "a failed send",
        new ApiTransportError("network", "Could not reach finance-service at http://x", undefined, {
          cause,
        }),
        504,
        FINANCE_NO_ANSWER,
      ],
      [
        "a missing ops token",
        new ApiTransportError("network", "FINANCE_SERVICE_OPS_TOKEN is not set"),
        502,
        COULD_NOT_SAVE,
      ],
      [
        "a missing actor",
        new ApiTransportError(
          "network",
          "An acting user is required for finance-service operations"
        ),
        502,
        COULD_NOT_SAVE,
      ],
      [
        "an unreadable reply",
        new ApiTransportError(
          "invalid-response",
          "The response doesn't match the documented shape (at payload.status: expected string)",
          202
        ),
        502,
        COULD_NOT_SAVE,
      ],
      ["anything else", new Error("boom"), 502, COULD_NOT_SAVE],
    ])(
      "answers %s in the portal's words, never as a success",
      async (_what, error, status, message) => {
        const log = vi.spyOn(console, "error").mockImplementation(() => {});
        const request = vi.fn(async () => {
          throw error;
        });
        const result = await approveRefund(
          { request } as unknown as ApiClient,
          9,
          pending.refundId
        );
        expect(result).toEqual({ ok: false, status, message });
        expect(log).toHaveBeenCalledWith(
          "[refunds]",
          expect.objectContaining({
            routeTemplate: "/ops/refunds/:refundId/approve",
            message: error.message,
          })
        );
      }
    );
  });

  it("reports a failed queue read as an error, not an empty queue", async () => {
    const request = vi.fn(async () => {
      throw new ApiTransportError("http", "finance-service answered 503", 503);
    });
    const read = await listPendingRefunds({ request } as unknown as ApiClient, 9);
    expect(read).toMatchObject({ ok: false, error: { status: 503 } });
  });
});

import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { createPayoutsApi } from "./api";

function clientReplying(data: unknown, resultCode = 200, errorCode?: string) {
  const request = vi.fn(async () => ({
    resultCode,
    success: resultCode < 400,
    message: resultCode < 400 ? "OK" : "The webhook changed",
    errorCode,
    data,
  }));
  return { client: { request } as unknown as ApiClient, request };
}

const webhook = {
  id: 45,
  merchant_id: 1,
  merchant_name: "Acme Traders",
  webhook_url: "https://acme.example/hooks",
  event_type: "PAYOUT_FAILED",
  idempotency_key: "payout-45-failed",
  subject: { type: "PAYOUT", public_id: "0193a2d1-abc", label: "ACME-NOV-W2-002" },
  status: "FAILED",
  status_description: "HTTP 503 from merchant",
  next_attempt_at: "2026-11-13T10:00:00.000Z",
  attempt_count: 2,
  last_attempt: {
    attempt_no: 2,
    http_status: 503,
    response_ms: 1240,
    error_message: "Service Unavailable",
    attempted_at: "2026-11-13T09:30:00.000Z",
  },
  created_at: "2026-11-13T09:00:00.000Z",
  version: "opaque-v2",
};

describe("payout webhooks API (PAY-10)", () => {
  it("maps payout webhook rows and forwards server-paged filters and EAT dates", async () => {
    const { client, request } = clientReplying({
      items: [webhook],
      page: 1,
      pageSize: 25,
      totalItems: 1,
      totalPages: 1,
      totals: { FAILED: 1 },
    });
    const page = await createPayoutsApi(client, "token").payoutWebhooks({
      status: "FAILED",
      eventType: "PAYOUT_FAILED",
      merchantId: 1,
      fromDay: "2026-11-13",
      toDay: "2026-11-13",
      search: "ACME",
      sort: { by: "created", order: "desc" },
    });
    expect(page.items[0]).toMatchObject({
      id: 45,
      eventType: "PAYOUT_FAILED",
      version: "opaque-v2",
      subject: { type: "PAYOUT", publicId: "0193a2d1-abc" },
      lastAttempt: { httpStatus: 503, attemptedAt: "2026-11-13T09:30:00.000Z" },
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "GET",
        path: "/payouts/webhooks",
        routeTemplate: "/payouts/webhooks",
        query: expect.objectContaining({
          status: "FAILED",
          event_type: "PAYOUT_FAILED",
          merchant_id: 1,
          search: "ACME",
          sort: "created_at:desc",
          from: "2026-11-12T21:00:00.000Z",
          to: "2026-11-13T21:00:00.000Z",
        }),
      }),
      expect.anything()
    );
  });

  it("maps opaque version, masked payload and ordered attempt details", async () => {
    const { client } = clientReplying({
      ...webhook,
      payload: { event_type: "PAYOUT_FAILED", destination_masked: "••••••5566" },
      attempts: [
        {
          attempt_no: 1,
          http_status: 503,
          response_ms: 1000,
          error_message: "Service Unavailable",
          attempted_at: "2026-11-13T09:00:00.000Z",
        },
        webhook.last_attempt,
      ],
    });
    await expect(createPayoutsApi(client, "token").payoutWebhook(45)).resolves.toMatchObject({
      version: "opaque-v2",
      payload: { destination_masked: "••••••5566" },
      attempts: [
        { attemptNo: 1, httpStatus: 503 },
        { attemptNo: 2, attemptedAt: "2026-11-13T09:30:00.000Z" },
      ],
    });
  });

  it("rejects payloads with unmasked number fields or secret-bearing keys", async () => {
    const unsafe = {
      ...webhook,
      payload: { event_type: "PAYOUT_FAILED", phone_number: false },
      attempts: [],
    };
    const { client } = clientReplying(unsafe);
    await expect(createPayoutsApi(client, "token").payoutWebhook(45)).rejects.toThrow();

    const secret = {
      ...webhook,
      payload: { event_type: "PAYOUT_FAILED", api_token: "invented-placeholder" },
      attempts: [],
    };
    const second = clientReplying(secret);
    await expect(createPayoutsApi(second.client, "token").payoutWebhook(45)).rejects.toThrow();
  });

  it("sends opaque version, idempotency and expected count on resend requests", async () => {
    const { client, request } = clientReplying({ count: 2, webhook_url: webhook.webhook_url });
    const api = createPayoutsApi(client, "token");
    await api.resendPayoutWebhook(45, "opaque-v2", "single-key");
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/webhooks/45/resend",
        routeTemplate: "/payouts/webhooks/:id/resend",
        body: { version: "opaque-v2" },
        idempotencyKey: "single-key",
      }),
      expect.anything()
    );
    await api.deadPayoutWebhooks(1);
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "GET",
        path: "/payouts/merchants/1/webhooks/dead",
        routeTemplate: "/payouts/merchants/:merchantId/webhooks/dead",
      }),
      expect.anything()
    );
    await api.resendDeadPayoutWebhooks(1, 2, "bulk-key");
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/merchants/1/webhooks/resend-dead",
        routeTemplate: "/payouts/merchants/:merchantId/webhooks/resend-dead",
        body: { expected_count: 2 },
        idempotencyKey: "bulk-key",
      }),
      expect.anything()
    );
  });

  it("preserves the BFF refusal code for stale resend", async () => {
    const { client } = clientReplying(null, 409, "STALE_VERSION");
    await expect(
      createPayoutsApi(client, "token").resendPayoutWebhook(45, "old", "retry-key")
    ).resolves.toMatchObject({ success: false, errorCode: "STALE_VERSION" });
  });
});

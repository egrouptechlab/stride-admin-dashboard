import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { createPayoutsApi } from "./api";

function clientReplying(data: unknown, resultCode = 200, errorCode?: string) {
  const request = vi.fn(async () => ({
    resultCode,
    success: resultCode < 400,
    message: resultCode < 400 ? "OK" : "No band covers that amount",
    errorCode,
    data,
  }));
  return { client: { request } as unknown as ApiClient, request };
}

const band = {
  min_amount: "1",
  max_amount: null,
  fixed_fee: "0",
  percent_bps: 150,
  min_fee: "5",
  max_fee: "200",
};
const plan = {
  id: 8,
  code: "PAY-STD-KES",
  name: "Standard payout",
  currency: "KES",
  rounding_mode: "HALF_UP",
  status: "ACTIVE",
  status_description: null,
  bands: [band],
  current_usage: 2,
  scheduled_usage: 1,
  created_at: "2026-03-01T09:00:00.000Z",
  updated_at: "2026-11-13T09:00:00.000Z",
};

describe("payout fee plans API (PAY-09)", () => {
  it("maps plan money, rounding mode, usage counts, and assignment windows", async () => {
    const { client } = clientReplying({
      items: [plan],
      page: 1,
      pageSize: 25,
      totalItems: 1,
      totalPages: 1,
      totals: { ACTIVE: 1 },
    });
    const api = createPayoutsApi(client, "token");
    const page = await api.payoutFeePlans({ search: "standard" });
    expect(page.items[0]).toMatchObject({
      roundingMode: "HALF_UP",
      currentUsage: 2,
      scheduledUsage: 1,
      bands: [{ minAmount: "1", percentBps: 150, maxFee: "200" }],
    });

    const detailApi = createPayoutsApi(
      clientReplying({
        ...plan,
        usage: [
          {
            merchant_id: 4,
            merchant_name: "Mama Mboga",
            destination_type: "BANK_ACCOUNT",
            effective_from: "2027-01-01T00:00:00.000Z",
            effective_to: null,
            current: false,
            scheduled: true,
          },
        ],
      }).client,
      "token"
    );
    await expect(detailApi.payoutFeePlan(8)).resolves.toMatchObject({
      usage: [{ merchantId: 4, destinationType: "BANK_ACCOUNT", scheduled: true }],
    });
  });

  it("returns the payout service's fee and total debit without calculating either", async () => {
    const { client, request } = clientReplying({
      amount: "1",
      fee: "1",
      total_debit: "2",
      currency: "KES",
      rounding_mode: "UP",
      band: { min_amount: "1", max_amount: null },
    });
    const reply = await createPayoutsApi(client, "token").previewPayoutFeePlan(8, "1");
    expect(reply).toEqual({
      ok: true,
      preview: {
        amount: "1",
        fee: "1",
        totalDebit: "2",
        currency: "KES",
        roundingMode: "UP",
        band: { minAmount: "1", maxAmount: null },
      },
    });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/fee-plans/8/preview",
        routeTemplate: "/payouts/fee-plans/:id/preview",
        body: { amount: "1" },
        idempotencyKey: expect.any(String),
      }),
      expect.anything()
    );
  });

  it("sends rounding settings and versioned, idempotent status changes", async () => {
    const { client, request } = clientReplying(plan);
    const api = createPayoutsApi(client, "token");
    const createBody = { code: "PAY-CUSTOM-KES", rounding_mode: "DOWN", bands: [band] };
    await api.createPayoutFeePlan(createBody, "create-key");
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/fee-plans",
        routeTemplate: "/payouts/fee-plans",
        body: createBody,
        idempotencyKey: "create-key",
      }),
      expect.anything()
    );

    await api.setPayoutFeePlanStatus(
      8,
      { status: "DISABLED", reason: "Replaced", updated_at: "plan-v1" },
      "status-key"
    );
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/fee-plans/8/status",
        routeTemplate: "/payouts/fee-plans/:id/status",
        body: { status: "DISABLED", reason: "Replaced", updated_at: "plan-v1" },
        idempotencyKey: "status-key",
      }),
      expect.anything()
    );
  });

  it("preserves service refusal codes for preview errors", async () => {
    const { client } = clientReplying(null, 422, "NO_BAND");
    await expect(createPayoutsApi(client, "token").previewPayoutFeePlan(8, "1")).resolves.toEqual({
      ok: false,
      message: "No band covers that amount",
      errorCode: "NO_BAND",
    });
  });
});

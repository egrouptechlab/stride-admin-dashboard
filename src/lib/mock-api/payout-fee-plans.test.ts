import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Payout fee plans are the CBO's (decided 2026-11-13); the COO has no access to them.
const CBO = "kevin.mutua";
const OPERATOR = "mercy.wambui";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
type Row = Record<string, unknown> & { id: number; updated_at: string };

function call(
  method: "GET" | "POST",
  path: string,
  routeTemplate: ApiRouteTemplate,
  as = CBO,
  body?: unknown,
  query?: Record<string, string>
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    body,
    query,
    idempotencyKey: method === "POST" ? crypto.randomUUID() : undefined,
    correlationId: "payout-fee-plans-test",
    token: issueMockToken(idOf(as)),
  }) as Promise<Reply>;
}

const createPlan = async (rounding_mode: string, code: string, min_amount = "1") =>
  call("POST", "/payouts/fee-plans", "/payouts/fee-plans", CBO, {
    code,
    name: `${code} plan`,
    currency: "KES",
    rounding_mode,
    bands: [
      {
        min_amount,
        max_amount: null,
        fixed_fee: "0",
        percent_bps: 5000,
        min_fee: "0",
        max_fee: null,
      },
    ],
  });

const preview = (id: number, amount: string) =>
  call("POST", `/payouts/fee-plans/${id}/preview`, "/payouts/fee-plans/:id/preview", CBO, {
    amount,
  });

beforeEach(() => resetMockStore());

describe("payout fee plans mock BFF (PAY-09)", () => {
  it("lists payout plans with rounding modes, bands, and current/scheduled assignment usage", async () => {
    const reply = await call("GET", "/payouts/fee-plans", "/payouts/fee-plans");
    const page = reply.data as { items: Row[]; totals: Record<string, number> };
    expect(reply.resultCode).toBe(200);
    expect(page.items.map((plan) => plan.code).sort()).toEqual([
      "PAY-BANK-KES",
      "PAY-STD-KES",
      "PAY-STD-UGX",
    ]);
    expect(page.items.find((plan) => plan.code === "PAY-STD-KES")).toMatchObject({
      rounding_mode: "HALF_UP",
      current_usage: 3,
      scheduled_usage: 0,
      bands: [expect.objectContaining({ min_amount: "1", percent_bps: 150 })],
    });
    expect(page.totals).toEqual({ ACTIVE: 3 });
  });

  it("keeps plan reads and writes behind psp.payout.fee_manage", async () => {
    expect(
      (await call("GET", "/payouts/fee-plans", "/payouts/fee-plans", OPERATOR)).resultCode
    ).toBe(403);
    expect(
      (
        await call("POST", "/payouts/fee-plans", "/payouts/fee-plans", OPERATOR, {
          code: "PAY-X-KES",
          name: "Test",
          currency: "KES",
          rounding_mode: "HALF_UP",
          bands: [],
        })
      ).resultCode
    ).toBe(403);
  });

  it("creates payout plans with SQL rounding modes and validates whole non-overlapping bands", async () => {
    const created = await createPlan("UP", "PAY-ROUND-UP");
    expect(created).toMatchObject({
      resultCode: 201,
      data: { rounding_mode: "UP", bands: [{ min_amount: "1", percent_bps: 5000 }] },
    });
    expect(
      await call("POST", "/payouts/fee-plans", "/payouts/fee-plans", CBO, {
        code: "PAY-ROUND-BAD",
        name: "Bad rounding plan",
        currency: "KES",
        rounding_mode: "BANKERS",
        bands: [],
      })
    ).toMatchObject({ resultCode: 422, errorCode: "VALIDATION" });
    expect(
      await call("POST", "/payouts/fee-plans", "/payouts/fee-plans", CBO, {
        code: "PAY-OVERLAP",
        name: "Overlapping plan",
        currency: "KES",
        rounding_mode: "HALF_UP",
        bands: [
          {
            min_amount: "1",
            max_amount: "100",
            fixed_fee: "0",
            percent_bps: 100,
            min_fee: "0",
            max_fee: null,
          },
          {
            min_amount: "50",
            max_amount: null,
            fixed_fee: "0",
            percent_bps: 100,
            min_fee: "0",
            max_fee: null,
          },
        ],
      })
    ).toMatchObject({ resultCode: 422, errorCode: "VALIDATION" });
  });

  it("returns service-calculated fees using HALF_UP, UP, and DOWN and includes total debit", async () => {
    const halfUp = await createPlan("HALF_UP", "PAY-ROUND-HALF");
    const up = await createPlan("UP", "PAY-ROUND-UP-2");
    const down = await createPlan("DOWN", "PAY-ROUND-DOWN");
    const ids = [halfUp, up, down].map((reply) => (reply.data as { id: number }).id);
    const previews = await Promise.all(ids.map((id) => preview(id, "1")));
    expect(previews.map((reply) => (reply.data as Row).fee)).toEqual(["1", "1", "0"]);
    expect(previews[0].data).toMatchObject({
      amount: "1",
      fee: "1",
      total_debit: "2",
      currency: "KES",
      rounding_mode: "HALF_UP",
    });
    expect(await preview(ids[0], "1.5")).toMatchObject({
      resultCode: 422,
      errorCode: "VALIDATION",
    });
    const noBand = await createPlan("HALF_UP", "PAY-NO-BAND", "2");
    expect(await preview((noBand.data as { id: number }).id, "1")).toMatchObject({
      resultCode: 422,
      errorCode: "NO_BAND",
    });
  });

  it("refuses to disable a plan with a scheduled future assignment window", async () => {
    const store = getMockStore();
    const plan = store.fee_plan.find((row) => row.code === "PAY-STD-UGX")!;
    store.fee_plan_window.push({
      id: 99,
      service: "PAYOUT",
      organisation_id: 1,
      merchant_service_id: null,
      destination_type: "BANK_ACCOUNT",
      fee_plan_id: plan.id,
      fee_paid_by_customer: false,
      effective_from: "2027-01-01T00:00:00.000Z",
      effective_to: null,
      is_deleted: false,
      created_at: "2026-11-13T00:00:00.000Z",
      updated_at: "2026-11-13T00:00:00.000Z",
    });
    const reply = await call(
      "POST",
      `/payouts/fee-plans/${plan.id}/status`,
      "/payouts/fee-plans/:id/status",
      CBO,
      { status: "DISABLED", reason: "Replaced soon", updated_at: plan.updated_at }
    );
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "PLAN_IN_USE" });
    expect((reply.data as { windows: Row[] }).windows).toContainEqual(
      expect.objectContaining({ destination_type: "BANK_ACCOUNT", scheduled: true })
    );
  });
});

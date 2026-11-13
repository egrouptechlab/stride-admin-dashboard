import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import {
  createPayoutFeePlanAction,
  loadPayoutFeePlansPageAction,
  previewPayoutFeePlanAction,
  setPayoutFeePlanStatusAction,
} from "./fee-plan-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const plan = (code: string) => getMockStore().fee_plan.find((row) => row.code === code)!;
const key = () => crypto.randomUUID();
const band = {
  minAmount: "1",
  maxAmount: "",
  fixedFee: "0",
  percentBps: "5000",
  minFee: "0",
  maxFee: "",
};

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payout fee plan actions (PAY-09)", () => {
  it("refuses plan reads and writes without psp.payout.fee_manage before any API call", async () => {
    signInAs("mercy.wambui");
    expect(await loadPayoutFeePlansPageAction({})).toMatchObject({ success: false });
    expect(await previewPayoutFeePlanAction(plan("PAY-STD-KES").id, "100")).toMatchObject({
      success: false,
    });
    expect(
      await createPayoutFeePlanAction({
        code: "PAY-NO-ACCESS",
        name: "No access",
        currency: "KES",
        roundingMode: "HALF_UP",
        bands: [band],
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    expect(
      await setPayoutFeePlanStatusAction({
        id: plan("PAY-STD-KES").id,
        status: "DISABLED",
        reason: "Replace",
        updatedAt: plan("PAY-STD-KES").updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    expect(sessionApi.calls).toBe(0);
  });

  it("validates bands and rounding mode before posting, then creates idempotently", async () => {
    signInAs("joseph.mwangi");
    const invalid = await createPayoutFeePlanAction({
      code: "PAY-INVALID",
      name: "Invalid plan",
      currency: "KES",
      roundingMode: "BANKERS",
      bands: [band],
      idempotencyKey: key(),
    });
    expect(invalid).toMatchObject({
      resultCode: 422,
      fieldErrors: { roundingMode: "Choose HALF_UP, UP or DOWN" },
    });
    const invalidBand = await createPayoutFeePlanAction({
      code: "PAY-BAD-BAND",
      name: "Bad band",
      currency: "KES",
      roundingMode: "HALF_UP",
      bands: [{ ...band, percentBps: "20000", fixedFee: "1.5" }],
      idempotencyKey: key(),
    });
    expect(invalidBand.fieldErrors).toMatchObject({
      "bands.0.percentBps": "0 to 10000 basis points (100%)",
      "bands.0.fixedFee": "Whole units, e.g. 25",
    });
    expect(sessionApi.calls).toBe(0);

    const input = {
      code: "PAY-ACTION-KES",
      name: "Action plan",
      currency: "KES",
      roundingMode: "UP",
      bands: [band],
      idempotencyKey: key(),
    };
    expect(await createPayoutFeePlanAction(input)).toMatchObject({ success: true });
    const count = getMockStore().fee_plan.filter((row) => row.code === input.code).length;
    expect(await createPayoutFeePlanAction(input)).toMatchObject({ success: true });
    expect(getMockStore().fee_plan.filter((row) => row.code === input.code)).toHaveLength(count);
    expect(plan(input.code).rounding_mode).toBe("UP");
  });

  it("shows service-calculated amount, fee and total debit, preserving refusal codes", async () => {
    signInAs("joseph.mwangi");
    const id = plan("PAY-STD-KES").id;
    expect(await previewPayoutFeePlanAction(id, "1,000")).toMatchObject({
      success: true,
      data: { amount: "1000", fee: "15", totalDebit: "1015" },
    });
    expect(await previewPayoutFeePlanAction(id, "10.5")).toMatchObject({
      success: false,
      message: expect.stringContaining("whole amount"),
    });
    await createPayoutFeePlanAction({
      code: "PAY-NO-BAND-ACTION",
      name: "No band action",
      currency: "KES",
      roundingMode: "HALF_UP",
      bands: [{ ...band, minAmount: "2" }],
      idempotencyKey: key(),
    });
    expect(await previewPayoutFeePlanAction(plan("PAY-NO-BAND-ACTION").id, "1")).toMatchObject({
      success: false,
      message: expect.stringContaining("(NO_BAND)"),
    });
  });

  it("passes the service's current-assignment disable refusal through with its code", async () => {
    signInAs("joseph.mwangi");
    const current = plan("PAY-STD-KES");
    expect(
      await setPayoutFeePlanStatusAction({
        id: current.id,
        status: "DISABLED",
        reason: "Replaced",
        updatedAt: current.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(PLAN_IN_USE)") });
  });
});

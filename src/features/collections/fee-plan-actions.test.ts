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
  createFeePlanAction,
  loadFeePlansPageAction,
  previewFeeAction,
  setFeePlanStatusAction,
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
  percentBps: "150",
  minFee: "5",
  maxFee: "200",
};

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("fee plan actions (COL-07)", () => {
  it("refuse without psp.fee.manage, and bad bands, before any API call", async () => {
    signInAs("faith.njeri");
    expect(
      await createFeePlanAction({
        code: "COL-X-KES",
        name: "X plan",
        currency: "KES",
        bands: [band],
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    signInAs("achieng.odera"); // the CBO
    const reply = await createFeePlanAction({
      code: "COL-X-KES",
      name: "X plan",
      currency: "KES",
      bands: [{ ...band, percentBps: "20000", fixedFee: "1.5" }],
      idempotencyKey: key(),
    });
    expect(reply).toMatchObject({
      resultCode: 422,
      fieldErrors: {
        "bands.0.percentBps": "0 to 10000 basis points (100%)",
        "bands.0.fixedFee": "Whole units, e.g. 25",
      },
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("create a plan and list it with the others", async () => {
    signInAs("achieng.odera"); // the CBO
    expect(
      await createFeePlanAction({
        code: "COL-PROMO-KES",
        name: "Promo (KES)",
        currency: "KES",
        bands: [band],
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
    const page = await loadFeePlansPageAction({ search: "promo" });
    expect(page.data?.items.map((row) => row.code)).toEqual(["COL-PROMO-KES"]);
  });

  it("pass PLAN_IN_USE through with its code", async () => {
    signInAs("achieng.odera"); // the CBO
    const standard = plan("COL-STD-KES");
    expect(
      await setFeePlanStatusAction({
        id: standard.id,
        status: "DISABLED",
        reason: "Replaced",
        updatedAt: standard.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(PLAN_IN_USE)") });
  });

  it("preview a fee from the service, refusing a fractional amount in the portal", async () => {
    signInAs("faith.njeri");
    expect(await previewFeeAction(plan("COL-STD-KES").id, "1,000")).toMatchObject({
      success: true,
      data: { fee: "15" },
    });
    expect(await previewFeeAction(plan("COL-STD-KES").id, "10.50")).toMatchObject({
      success: false,
    });
    expect(await previewFeeAction(plan("COL-LOW-KES").id, "50000")).toMatchObject({
      success: false,
      message: expect.stringContaining("No band"),
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

// Fee plans are the CBO's (decided 2026-11-13); the COO reads them.
const CBO = "achieng.odera";
const idOf = (username: string) => DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;
type Row = Record<string, unknown>;
type Plan = Row & {
  id: number;
  code: string;
  status: string;
  updated_at: string;
  bands: Row[];
  current_usage: number;
};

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
    correlationId: "fee-plans-test",
    token: issueMockToken(idOf(as)),
  });
}
const plans = async (query: Record<string, string> = {}) =>
  (
    await call(
      "GET",
      "/collections/fee-plans",
      "/collections/fee-plans",
      "faith.njeri",
      undefined,
      query
    )
  ).data as {
    items: Plan[];
    totals: Record<string, number>;
  };
const planBy = async (code: string) =>
  (await plans({ pageSize: "100" })).items.find((plan) => plan.code === code)!;
const band = (over: Row = {}) => ({
  min_amount: "1",
  max_amount: null,
  fixed_fee: "0",
  percent_bps: 150,
  min_fee: "5",
  max_fee: "200",
  ...over,
});
const create = (body: Row, as = CBO) =>
  call("POST", "/collections/fee-plans", "/collections/fee-plans", as, body);
const setStatus = async (code: string, status: string, reason: string) => {
  const plan = await planBy(code);
  return call(
    "POST",
    `/collections/fee-plans/${plan.id}/status`,
    "/collections/fee-plans/:id/status",
    CBO,
    {
      status,
      reason,
      updated_at: plan.updated_at,
    }
  );
};
const preview = async (code: string, amount: string) =>
  call(
    "POST",
    `/collections/fee-plans/${(await planBy(code)).id}/preview`,
    "/collections/fee-plans/:id/preview",
    "faith.njeri",
    { amount }
  );

beforeEach(() => resetMockStore());

describe("GET /collections/fee-plans (COL-07)", () => {
  it("lists collection plans only, with their bands, current usage and status totals", async () => {
    const page = await plans();
    expect(page.items.map((plan) => plan.code).sort()).toEqual([
      "COL-LOW-KES",
      "COL-STD-KES",
      "COL-STD-UGX",
    ]);
    const standard = await planBy("COL-STD-KES");
    expect(standard.current_usage).toBe(4);
    expect(standard.bands[0]).toEqual({
      min_amount: "1",
      max_amount: null,
      fixed_fee: "0",
      percent_bps: 150,
      min_fee: "5",
      max_fee: "200",
    });
    expect(page.totals).toEqual({ ACTIVE: 3 });
  });

  it("shows which merchant services use a plan, and when", async () => {
    const standard = await planBy("COL-STD-KES");
    const detail = (
      await call(
        "GET",
        `/collections/fee-plans/${standard.id}`,
        "/collections/fee-plans/:id",
        "faith.njeri"
      )
    ).data as {
      usage: Row[];
    };
    expect(detail.usage).toContainEqual(
      expect.objectContaining({
        merchant_name: "Acme Traders",
        service_code: "ACME_SHOP",
        current: true,
      })
    );
  });
});

describe("creating a plan", () => {
  it("creates a plan with bands, and refuses a duplicate code", async () => {
    const body = {
      code: "COL-PROMO-KES",
      name: "Promo (KES)",
      currency: "KES",
      bands: [band({ max_amount: "1000" }), band({ min_amount: "1001", percent_bps: 100 })],
    };
    expect((await create(body)).resultCode).toBe(201);
    expect((await planBy("COL-PROMO-KES")).bands).toHaveLength(2);
    expect(await create(body)).toMatchObject({ resultCode: 422, errorCode: "DUPLICATE" });
    expect(getMockStore().audit_log.some((row) => row.action === "FEE_PLAN_CREATED")).toBe(true);
  });

  it("refuses bands that break the rules, naming the band and field", async () => {
    const reply = await create({
      code: "COL-BAD-KES",
      name: "Bad",
      currency: "KES",
      bands: [
        band({ max_amount: "1000" }),
        band({ min_amount: "500", max_amount: "900", percent_bps: 20000, fixed_fee: "2.5" }),
      ],
    });
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "VALIDATION" });
    const fields = (reply as { errors: { field: string }[] }).errors.map((error) => error.field);
    expect(fields).toEqual(
      expect.arrayContaining(["bands[1].percent_bps", "bands[1].fixed_fee", "bands[1].min_amount"])
    );
  });

  it("is refused without psp.fee.manage", async () => {
    expect(
      (
        await create(
          { code: "COL-X-KES", name: "X", currency: "KES", bands: [band()] },
          "faith.njeri"
        )
      ).resultCode
    ).toBe(403);
  });
});

describe("disabling a plan", () => {
  it("is refused while a current window uses it, saying which", async () => {
    const reply = await setStatus("COL-STD-KES", "DISABLED", "Replaced by a new plan");
    expect(reply).toMatchObject({ resultCode: 422, errorCode: "PLAN_IN_USE" });
    expect((reply.data as { windows: Row[] }).windows).toContainEqual(
      expect.objectContaining({ merchant_name: "Acme Traders", service_code: "ACME_SHOP" })
    );
  });

  it("disables an unused plan with a reason, and re-enables it", async () => {
    expect((await setStatus("COL-LOW-KES", "DISABLED", "Not offered any more")).resultCode).toBe(
      200
    );
    expect((await planBy("COL-LOW-KES")).status).toBe("DISABLED");
    expect((await setStatus("COL-LOW-KES", "ACTIVE", "Offered again")).resultCode).toBe(200);
  });
});

describe("previewing a fee (calculated by the collection service)", () => {
  it("applies the band's percentage within its minimum and maximum fee", async () => {
    expect((await preview("COL-STD-KES", "1000")).data).toMatchObject({
      fee: "15",
      currency: "KES",
    });
    expect((await preview("COL-STD-KES", "100")).data).toMatchObject({ fee: "5" });
    expect((await preview("COL-STD-KES", "100000")).data).toMatchObject({ fee: "200" });
  });

  it("refuses a fractional amount and says when no band covers it", async () => {
    expect((await preview("COL-STD-KES", "100.5")).resultCode).toBe(422);
    expect(await preview("COL-LOW-KES", "50000")).toMatchObject({
      resultCode: 422,
      errorCode: "NO_BAND",
    });
  });
});

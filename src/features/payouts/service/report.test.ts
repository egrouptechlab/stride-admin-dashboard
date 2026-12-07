import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import type { PayoutLookupApi } from "./api";
import { defaultChargeQuery, type ChargeQuery, type ChargeReport } from "./model";
import { loadChargeReport } from "./report";

const report = (totals: ChargeReport["totals"], total = 3): ChargeReport => ({
  page: { records: [], page: 1, size: 25, total },
  totals,
});

/** An api whose charge report answers by who paid, and records each query it was asked. */
function apiAnswering(byPayer: Record<string, ChargeReport | "fail">): {
  api: PayoutLookupApi;
  asked: ChargeQuery[];
} {
  const asked: ChargeQuery[] = [];
  const charges = vi.fn(async (query: ChargeQuery) => {
    asked.push(query);
    const answer = byPayer[query.paidBy || "any"];
    return answer === "fail" || !answer
      ? {
          ok: false as const,
          error: { endpoint: "GET /ops/payouts/charges", status: 503, message: "Down", body: "" },
        }
      : { ok: true as const, data: answer };
  });
  return { api: { charges } as unknown as PayoutLookupApi, asked };
}

describe("the payout charge report's payer totals", () => {
  it("reads each payer's totals with a one-row read of the same filters", async () => {
    const { api, asked } = apiAnswering({
      any: report([{ currency: "KES", amount: "46.50" }]),
      MERCHANT: report([{ currency: "KES", amount: "40.00" }]),
      CUSTOMER: report([{ currency: "KES", amount: "6.50" }]),
    });
    const read = await loadChargeReport(api, { ...defaultChargeQuery(), merchantId: "7" });
    expect(read.ok && read.data.byPayer).toEqual({
      MERCHANT: [{ currency: "KES", amount: "40.00" }],
      CUSTOMER: [{ currency: "KES", amount: "6.50" }],
    });
    expect(asked.slice(1)).toEqual([
      expect.objectContaining({ paidBy: "MERCHANT", merchantId: "7", page: 1, size: 1 }),
      expect.objectContaining({ paidBy: "CUSTOMER", merchantId: "7", page: 1, size: 1 }),
    ]);
  });

  it("skips the payer the filter leaves out, and says so", async () => {
    const { api, asked } = apiAnswering({
      MERCHANT: report([{ currency: "KES", amount: "40.00" }]),
    });
    const read = await loadChargeReport(api, { ...defaultChargeQuery(), paidBy: "MERCHANT" });
    expect(read.ok && read.data.byPayer).toEqual({
      MERCHANT: [{ currency: "KES", amount: "40.00" }],
      CUSTOMER: undefined,
    });
    expect(asked).toHaveLength(2);
  });

  it("shows a payer's totals as unavailable when its read fails, not as zero", async () => {
    const { api } = apiAnswering({
      any: report([{ currency: "KES", amount: "46.50" }]),
      MERCHANT: report([]),
      CUSTOMER: "fail",
    });
    const read = await loadChargeReport(api, defaultChargeQuery());
    expect(read.ok && read.data.byPayer).toEqual({ MERCHANT: [], CUSTOMER: null });
  });

  it("fails as a whole when the report itself fails", async () => {
    const { api } = apiAnswering({ any: "fail" });
    const read = await loadChargeReport(api, defaultChargeQuery());
    expect(read).toMatchObject({ ok: false, error: { status: 503 } });
  });
});

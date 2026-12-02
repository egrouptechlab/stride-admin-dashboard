import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("../config/api", () => ({ configApi: vi.fn() }));
import type { LookupApi } from "./api";
import { defaultChargeReportQuery, type ChargeReportPage } from "./model";
import { loadChargeReport } from "./report";

const page = (totals: ChargeReportPage["totals"]): ChargeReportPage => ({
  records: [],
  pageNumber: 1,
  pageSize: 10,
  totalRecords: 0,
  totalPages: 0,
  totals,
});

const KES = (amount: string) => [{ currencyCode: "KES", totalAmount: amount }];

function fakeApi(byPayer: Record<string, ChargeReportPage | "fail">) {
  const chargeReport = vi.fn(async (query: Record<string, string>) => {
    const answer = byPayer[query.paidBy ?? "ALL"];
    return answer === "fail"
      ? ({ ok: false, error: { message: "down" } } as never)
      : { ok: true as const, data: answer };
  });
  return { api: { chargeReport } as unknown as LookupApi, chargeReport };
}

describe("loadChargeReport", () => {
  it("defaults to 10 rows a page", () => {
    expect(defaultChargeReportQuery().pageSize).toBe(10);
  });

  it("reads each payer's totals with one-row reads", async () => {
    const { api, chargeReport } = fakeApi({
      ALL: page(KES("300.00")),
      MERCHANT: page(KES("200.00")),
      CUSTOMER: page(KES("100.00")),
    });
    const result = await loadChargeReport(api, defaultChargeReportQuery());
    expect(result.ok && result.data.byPayer).toEqual({
      MERCHANT: KES("200.00"),
      CUSTOMER: KES("100.00"),
    });
    expect(chargeReport).toHaveBeenCalledWith(
      expect.objectContaining({ paidBy: "MERCHANT", page: "0", size: "1" })
    );
  });

  it("uses the page's own totals for the filtered payer and leaves the other out", async () => {
    const { api, chargeReport } = fakeApi({ CUSTOMER: page(KES("100.00")) });
    const result = await loadChargeReport(api, {
      ...defaultChargeReportQuery(),
      paidBy: "CUSTOMER",
    });
    expect(result.ok && result.data.byPayer).toEqual({ CUSTOMER: KES("100.00") });
    expect(chargeReport).toHaveBeenCalledTimes(1);
  });

  it("marks a payer whose read failed without hiding the page", async () => {
    const { api } = fakeApi({ ALL: page(KES("300.00")), MERCHANT: "fail", CUSTOMER: page([]) });
    const result = await loadChargeReport(api, defaultChargeReportQuery());
    expect(result.ok && result.data.byPayer).toEqual({ MERCHANT: null, CUSTOMER: [] });
  });
});

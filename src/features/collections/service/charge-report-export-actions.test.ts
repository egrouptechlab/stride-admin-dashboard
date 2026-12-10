import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeReport = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ lookupApi: async () => ({ chargeReport: fakeReport }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportChargeReportAction } from "./charge-report-export-actions";
import { defaultChargeReportQuery, type ChargeReportRow } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A charge-report page of `count` charges, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number) => ({
  ok: true as const,
  data: {
    records: Array.from({ length: count }, (_, i) => ({
      paymentRequestPublicId: `PR${first + i}`,
      requestStatus: "PAID",
      merchantCode: "M1",
      merchantTradingName: "Merchant One",
      paidBy: "CUSTOMER",
      baseAmount: "100.00",
      amount: "2.00",
      currencyCode: "KES",
    })) as ChargeReportRow[],
    totals: [],
    totalRecords: total,
    pageNumber: 0,
    pageSize: 100,
    totalPages: Math.ceil(total / 100),
  },
});

beforeEach(() => {
  resetMockStore();
  fakeReport.mockReset();
});

describe("charge report export action", () => {
  it("refuses without psp.collection.view and psp.report.view", async () => {
    signInAs("john.doe");
    expect(await exportChargeReportAction(defaultChargeReportQuery())).toMatchObject({
      success: false,
    });
    expect(fakeReport).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV", async () => {
    signInAs("mercy.wambui");
    fakeReport
      .mockResolvedValueOnce(pageOf(1, 100, 101))
      .mockResolvedValueOnce(pageOf(101, 1, 101));
    const result = await exportChargeReportAction({
      ...defaultChargeReportQuery(),
      paidBy: "CUSTOMER",
    });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^collection-charges-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Payment request","Merchant transaction reference"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"PR101"');
    expect(fakeReport.mock.calls[0][0]).toMatchObject({
      paidBy: "CUSTOMER",
      page: "0",
      size: "100",
    });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    signInAs("mercy.wambui");
    fakeReport.mockResolvedValueOnce(pageOf(1, 100, 10_001));
    expect(await exportChargeReportAction(defaultChargeReportQuery())).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

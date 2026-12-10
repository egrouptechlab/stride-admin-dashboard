import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeCharges = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ payoutLookupApi: async () => ({ charges: fakeCharges }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportPayoutChargesAction } from "./charge-export-actions";
import { defaultChargeQuery, type PayoutChargeRow } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A charge report's page of `count` rows, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, page: number) => ({
  ok: true as const,
  data: {
    page: {
      records: Array.from({ length: count }, (_, i) => ({
        payoutPublicId: `P${first + i}`,
        chargeTypeCode: "FEE",
        paidBy: "MERCHANT",
        baseAmount: "10.00",
        amount: "10.00",
        currency: "KES",
      })) as PayoutChargeRow[],
      total,
      page,
      size: 100,
    },
    totals: [],
  },
});

beforeEach(() => {
  resetMockStore();
  fakeCharges.mockReset();
});

describe("payout charges export action", () => {
  it("refuses without psp.payout.view and psp.report.view", async () => {
    signInAs("john.doe");
    expect(await exportPayoutChargesAction(defaultChargeQuery())).toMatchObject({
      success: false,
    });
    expect(fakeCharges).not.toHaveBeenCalled();
  });

  it("walks every page of the charge filters into one CSV, named by the EAT day", async () => {
    signInAs("mercy.wambui");
    fakeCharges
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportPayoutChargesAction({ ...defaultChargeQuery(), paidBy: "MERCHANT" });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^payout-charges-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Payout ID","Merchant transaction ID"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"P101"');
    expect(fakeCharges.mock.calls[0][0]).toMatchObject({
      paidBy: "MERCHANT",
      page: 1,
      size: 100,
    });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    signInAs("mercy.wambui");
    fakeCharges.mockResolvedValueOnce(pageOf(1, 100, 10_001, 1));
    expect(await exportPayoutChargesAction(defaultChargeQuery())).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

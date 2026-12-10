import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeMade = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ payoutLookupApi: async () => ({ made: fakeMade }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportPayoutsMadeAction } from "./made-export-actions";
import { defaultPayoutQuery, type PayoutRow } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A made report's page of `count` rows, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, page: number) => ({
  ok: true as const,
  data: {
    page: {
      records: Array.from({ length: count }, (_, i) => ({
        payoutId: `P${first + i}`,
        status: "SUCCESS",
        payoutType: "PAYOUT",
        destinationType: "TILL",
        amount: "10.00",
        customerCharges: null,
        merchantCharges: null,
      })) as PayoutRow[],
      total,
      page,
      size: 100,
    },
    totals: null,
  },
});

beforeEach(() => {
  resetMockStore();
  fakeMade.mockReset();
});

describe("payouts made export action", () => {
  it("refuses without psp.payout.view and psp.report.view", async () => {
    signInAs("john.doe");
    expect(await exportPayoutsMadeAction(defaultPayoutQuery())).toMatchObject({ success: false });
    expect(fakeMade).not.toHaveBeenCalled();
  });

  it("walks every page of the made filters into one CSV, always for paid payouts", async () => {
    signInAs("mercy.wambui");
    fakeMade
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportPayoutsMadeAction({ ...defaultPayoutQuery(), status: "FAILED" });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^payouts-made-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Payout ID","Merchant transaction ID"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"P101"');
    expect(fakeMade.mock.calls[0][0]).toMatchObject({ status: "SUCCESS", page: 1, size: 100 });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    signInAs("mercy.wambui");
    fakeMade.mockResolvedValueOnce(pageOf(1, 100, 10_001, 1));
    expect(await exportPayoutsMadeAction(defaultPayoutQuery())).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeList = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ payoutLookupApi: async () => ({ list: fakeList }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportPayoutsAction } from "./export-actions";
import { defaultPayoutQuery, type PayoutRow } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A payout-service page of `count` rows, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, page: number) => ({
  ok: true as const,
  data: {
    records: Array.from({ length: count }, (_, i) => ({
      payoutId: `P${first + i}`,
      status: "SUCCESS",
      payoutType: "PAYOUT",
      destinationType: "TILL",
    })) as PayoutRow[],
    total,
    page,
    size: 100,
  },
});

beforeEach(() => {
  resetMockStore();
  fakeList.mockReset();
});

describe("payouts export action", () => {
  it("refuses without psp.payout.view and psp.report.view", async () => {
    signInAs("john.doe");
    expect(await exportPayoutsAction(defaultPayoutQuery())).toMatchObject({ success: false });
    expect(fakeList).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV, named by the EAT day", async () => {
    signInAs("mercy.wambui");
    fakeList
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportPayoutsAction({ ...defaultPayoutQuery(), status: "SUCCESS" });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^payouts-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Payout ID","Status","Type","Paid to"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"P101"');
    expect(fakeList.mock.calls[0][0]).toMatchObject({ status: "SUCCESS", page: 1, size: 100 });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    signInAs("mercy.wambui");
    fakeList.mockResolvedValueOnce(pageOf(1, 100, 10_001, 1));
    expect(await exportPayoutsAction(defaultPayoutQuery())).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

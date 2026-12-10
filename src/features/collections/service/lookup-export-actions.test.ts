import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeList = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ lookupApi: async () => ({ list: fakeList, record: vi.fn() }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportLookupAction } from "./lookup-export-actions";
import { defaultListQuery, type LookupRow } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A service page of `count` payment requests, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number) => ({
  ok: true as const,
  data: {
    records: Array.from({ length: count }, (_, i) => ({
      source: "requests",
      raw: {},
      row: {
        publicId: `PR${first + i}`,
        status: "PAID",
        amount: "100.00",
        merchantCode: "M1",
        merchantTradingName: "Merchant One",
        createdAt: "2026-01-01T00:00:00Z",
      },
    })) as LookupRow[],
    totalRecords: total,
    pageNumber: 0,
    pageSize: 100,
    totalPages: Math.ceil(total / 100),
  },
});

beforeEach(() => {
  resetMockStore();
  fakeList.mockReset();
});

describe("collection lookup export action", () => {
  it("refuses without psp.collection.view and psp.report.view", async () => {
    signInAs("john.doe");
    expect(await exportLookupAction(defaultListQuery("requests"))).toMatchObject({
      success: false,
    });
    expect(fakeList).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV, named by the EAT day", async () => {
    signInAs("mercy.wambui");
    fakeList.mockResolvedValueOnce(pageOf(1, 100, 101)).mockResolvedValueOnce(pageOf(101, 1, 101));
    const result = await exportLookupAction({ ...defaultListQuery("requests"), status: "PAID" });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^payment-requests-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Public ID","Status","Amount","Merchant"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"PR101"');
    expect(fakeList.mock.calls[0][1]).toMatchObject({ status: "PAID", page: "0", size: "100" });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    signInAs("mercy.wambui");
    fakeList.mockResolvedValueOnce(pageOf(1, 100, 10_001));
    expect(await exportLookupAction(defaultListQuery("requests"))).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

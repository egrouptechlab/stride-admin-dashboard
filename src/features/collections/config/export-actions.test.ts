import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeMerchants = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ configApi: async () => ({ merchants: fakeMerchants }) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportMerchantsAction } from "./export-actions";
import type { ConfigMerchant, MerchantQuery } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

const query = { search: "", page: 1 } as MerchantQuery;

/** A service page of `count` merchants, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number) => ({
  ok: true as const,
  data: {
    records: Array.from({ length: count }, (_, i) => ({
      id: first + i,
      tradingName: `Merchant ${first + i}`,
      email: `m${first + i}@example.com`,
      merchantCode: `M${first + i}`,
      industryMcc: "5411",
      countryName: "Kenya",
      identityStatus: "VERIFIED",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-02T00:00:00Z",
    })) as ConfigMerchant[],
    totalRecords: total,
    pageNumber: 0,
    pageSize: 100,
    totalPages: Math.ceil(total / 100),
  },
});

beforeEach(() => {
  resetMockStore();
  fakeMerchants.mockReset();
});

describe("merchant register export action", () => {
  it("refuses without the collection view and report permissions", async () => {
    signInAs("john.doe");
    expect(await exportMerchantsAction("collection", query)).toMatchObject({ success: false });
    expect(fakeMerchants).not.toHaveBeenCalled();
  });

  it("walks every page into one CSV", async () => {
    signInAs("mercy.wambui");
    fakeMerchants
      .mockResolvedValueOnce(pageOf(1, 100, 101))
      .mockResolvedValueOnce(pageOf(101, 1, 101));
    const result = await exportMerchantsAction("collection", query);
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^merchants-collection-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(result.content.split("\r\n")).toHaveLength(102);
    expect(fakeMerchants).toHaveBeenCalledTimes(2);
  });
});

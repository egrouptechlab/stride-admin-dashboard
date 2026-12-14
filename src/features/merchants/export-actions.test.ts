import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakes = vi.hoisted(() => ({ list: vi.fn(), options: vi.fn() }));
vi.mock("./api", () => ({ merchantsApi: { list: fakes.list, options: fakes.options } }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportMerchantsAction } from "./export-actions";
import type { MerchantPage, MerchantSummary } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

const merchant = (id: number): MerchantSummary => ({
  id,
  legalName: `Legal ${id}`,
  tradingName: `Merchant ${id}`,
  registrationNumber: null,
  countryCode: "KE",
  merchantCode: null,
  status: "ACTIVE",
  kybStatus: "APPROVED",
  stage: "LIVE",
  effectiveStatus: "ACTIVE",
  features: [{ feature: "COLLECTION", status: "ACTIVE" }],
  documentCount: 2,
  organisationType: null,
  documentsAwaitingReview: 0,
  peopleCount: 1,
  userCount: 0,
  createdBy: null,
  createdAt: "2024-05-01T08:00:00Z",
  updatedAt: "2024-05-01T08:00:00Z",
});

/** A merchants-service page of `count` rows, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, page: number): MerchantPage => ({
  items: Array.from({ length: count }, (_, i) => merchant(first + i)),
  page,
  pageSize: 100,
  totalItems: total,
  totalPages: Math.ceil(total / 100),
  totals: {},
});

beforeEach(() => {
  resetMockStore();
  fakes.list.mockReset();
  fakes.options.mockReset();
  fakes.options.mockResolvedValue({ countries: [{ code: "KE", name: "Kenya" }] });
});

describe("merchants export action", () => {
  it("refuses without psp.merchant.view and psp.report.view", async () => {
    signInAs("john.doe");
    expect(await exportMerchantsAction({})).toMatchObject({ success: false });
    expect(fakes.list).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV, named by the EAT day", async () => {
    signInAs("super.admin");
    fakes.list
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportMerchantsAction({ stage: "LIVE" });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^merchants-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(
      /^"Merchant","Legal name","Registration number","Merchant code","Organisation type","Country","Stage"/
    );
    expect(lines).toHaveLength(102);
    expect(lines[1]).toContain('"Kenya"');
    expect(fakes.list.mock.calls[0][0]).toMatchObject({ stage: "LIVE", page: 1, pageSize: 100 });
    expect(fakes.list.mock.calls[1][0]).toMatchObject({ page: 2 });
  });
});

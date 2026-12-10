import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeAccounts = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({
  financeReportsApi: async () => ({
    accounts: fakeAccounts,
    float: async () => ({ ok: false, error: { message: "unavailable" } }),
  }),
}));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportAccountsAction, exportHoldsAction } from "./export-actions";
import { defaultAccountsQuery, defaultHoldsQuery, type AccountRow } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A finance-service page of `count` accounts, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, pageNumber: number) => ({
  ok: true as const,
  data: {
    records: Array.from({ length: count }, (_, i) => ({
      accountId: first + i,
      accountName: `Account ${first + i}`,
      accountType: "MERCHANT_WALLET",
      ownerType: "MERCHANT",
      ownerName: "Acme",
      ownerRef: "7",
      currency: "KES",
      balanceIncreasesOn: "CREDIT",
      balance: "10.00",
      entryCount: 1,
      lastEntryAt: null,
      allowNegative: false,
      status: "ACTIVE",
      updatedAt: null,
      version: 1,
    })) as AccountRow[],
    pageNumber,
    pageSize: 100,
    totalRecords: total,
    totalPages: Math.ceil(total / 100),
  },
});

beforeEach(() => {
  resetMockStore();
  fakeAccounts.mockReset();
});

describe("finance export actions", () => {
  it("refuses holds without the ledger and payout views", async () => {
    signInAs("john.doe");
    expect(await exportHoldsAction(defaultHoldsQuery())).toMatchObject({ success: false });
  });

  it("walks every page of the accounts into one CSV, named by the EAT day", async () => {
    signInAs("joseph.mwangi");
    fakeAccounts
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportAccountsAction(defaultAccountsQuery());
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^ledger-accounts-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Account","Account ID","Type"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"Account 101"');
    expect(fakeAccounts.mock.calls[0][0]).toMatchObject({ page: 1, pageSize: 100 });
    expect(fakeAccounts.mock.calls[1][0]).toMatchObject({ page: 2, pageSize: 100 });
  });

  it("refuses to export past the row cap rather than cutting the file short", async () => {
    signInAs("joseph.mwangi");
    fakeAccounts.mockResolvedValueOnce(pageOf(1, 100, 10_001, 1));
    expect(await exportAccountsAction(defaultAccountsQuery())).toMatchObject({
      success: false,
      error: expect.stringContaining("10000"),
    });
  });
});

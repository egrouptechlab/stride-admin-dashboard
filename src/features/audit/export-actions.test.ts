import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeList = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ auditApi: { list: fakeList } }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportAuditAction } from "./export-actions";
import type { AuditEntryView } from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** An audit page of `count` rows, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, page: number) => ({
  items: Array.from({ length: count }, (_, i) => ({
    id: first + i,
    userName: "Amina",
    action: "STAFF_CREATED",
    entityType: "user_account",
    entityId: 7,
    organisationName: null,
    createdAt: "2026-12-01T06:00:00.000Z",
  })) as AuditEntryView[],
  page,
  pageSize: 100,
  totalItems: total,
  totalPages: Math.ceil(total / 100),
  totals: { all: total, today: 0, last7Days: 0, failedLogins7Days: 0 },
});

beforeEach(() => {
  resetMockStore();
  fakeList.mockReset();
});

describe("audit export action", () => {
  it("refuses without psp.audit.view and psp.report.view", async () => {
    signInAs("peter.kamau");
    expect(await exportAuditAction({ page: 1, pageSize: 10 })).toMatchObject({ success: false });
    expect(fakeList).not.toHaveBeenCalled();
  });

  it("walks every page of the filters into one CSV, named by the EAT day", async () => {
    signInAs("super.admin");
    fakeList
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportAuditAction({ action: "STAFF_CREATED", fromDay: "2026-12-01" });
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^audit-log-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"When","Who","Action","Record","Merchant"/);
    expect(lines).toHaveLength(102);
    expect(lines[1]).toContain('"Staff account #7"');
    expect(fakeList.mock.calls[0][0]).toMatchObject({
      action: "STAFF_CREATED",
      fromDay: "2026-12-01",
      page: 1,
      pageSize: 100,
    });
    expect(fakeList.mock.calls[1][0]).toMatchObject({ page: 2 });
  });
});

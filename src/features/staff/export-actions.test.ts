import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const fakeList = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ staffApi: { list: fakeList } }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportStaffAction } from "./export-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

/** A staff page of `count` accounts, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number) => ({
  items: Array.from({ length: count }, (_, i) => ({
    id: first + i,
    name: `Staff ${first + i}`,
    username: `staff.${first + i}`,
    email: null,
    roles: [{ code: "PSP_ADMIN", name: "Admin" }],
    backOffice: "ACTIVE",
    status: "ACTIVE",
    updatedAt: "2026-01-01T00:00:00Z",
  })),
  totalItems: total,
});

beforeEach(() => {
  resetMockStore();
  fakeList.mockReset();
});

describe("staff export action", () => {
  it("refuses without psp.staff.manage", async () => {
    signInAs("peter.kamau");
    const result = await exportStaffAction({ page: 1, pageSize: 25 });
    expect(result.success).toBe(false);
    expect(fakeList).not.toHaveBeenCalled();
  });

  it("walks every page into one CSV", async () => {
    signInAs("super.admin");
    fakeList
      .mockResolvedValueOnce(pageOf(1, 100, 150))
      .mockResolvedValueOnce(pageOf(101, 50, 150));

    const result = await exportStaffAction({ page: 1, pageSize: 25, status: "ACTIVE" });

    expect(fakeList).toHaveBeenCalledTimes(2);
    expect(fakeList.mock.calls[0][0]).toMatchObject({ status: "ACTIVE", page: 1, pageSize: 100 });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.filename).toMatch(/^staff-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(result.content.split("\r\n")).toHaveLength(1 + 150);
  });

  it("refuses above the 10,000-row cap without fetching rows", async () => {
    signInAs("super.admin");
    fakeList.mockResolvedValueOnce(pageOf(1, 100, 10_001));

    const result = await exportStaffAction({ page: 1, pageSize: 25 });

    expect(result.success).toBe(false);
    expect(fakeList).toHaveBeenCalledTimes(1);
  });
});

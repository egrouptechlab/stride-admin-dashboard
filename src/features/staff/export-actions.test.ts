import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const fakeList = vi.hoisted(() => vi.fn());
vi.mock("./api", () => ({ staffApi: { list: fakeList } }));
import { signInAs } from "@/test/session";
import { exportStaffAction } from "./export-actions";

/** A staff page of `count` accounts, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number) => ({
  items: Array.from({ length: count }, (_, i) => ({
    id: first + i,
    name: `Staff ${first + i}`,
    username: `staff.${first + i}`,
    email: null,
    roles: [{ code: "BACKOFFICE_ADMIN", name: "Admin" }],
    backOffice: "ACTIVE",
    status: "ACTIVE",
    updatedAt: "2026-01-01T00:00:00Z",
  })),
  totalItems: total,
});

beforeEach(() => {
  fakeList.mockReset();
});

describe("staff export action", () => {
  it("refuses without backoffice.staff.manage", async () => {
    signInAs("peter.kamau");
    const result = await exportStaffAction({ page: 1, pageSize: 25 });
    expect(result.success).toBe(false);
    expect(fakeList).not.toHaveBeenCalled();
  });

  it("walks every page into one CSV", async () => {
    signInAs("super.admin");
    fakeList.mockResolvedValueOnce(pageOf(1, 100, 150)).mockResolvedValueOnce(pageOf(101, 50, 150));

    const result = await exportStaffAction({ page: 1, pageSize: 25, status: "ACTIVE" });

    expect(fakeList).toHaveBeenCalledTimes(2);
    expect(fakeList.mock.calls[0][0]).toMatchObject({ status: "ACTIVE", page: 1, pageSize: 100 });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.filename).toMatch(/^users-\d{4}-\d{2}-\d{2}\.csv$/);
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

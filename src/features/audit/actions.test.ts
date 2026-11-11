import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { loadAuditPageAction, loadHistoryAction } from "./actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

beforeEach(() => resetMockStore());

describe("audit actions", () => {
  it("open the audit log only with psp.audit.view", async () => {
    signInAs("ian.mugo");
    expect((await loadAuditPageAction({})).success).toBe(true);
    signInAs("mercy.wambui");
    expect(await loadAuditPageAction({})).toMatchObject({ success: false, data: null });
  });

  it("let a staff manager read a staff account's history without the audit code", async () => {
    signInAs("ian.mugo");
    const history = await loadHistoryAction("user_account", 17);
    expect(history.data?.map((entry) => entry.action)).toEqual([
      "STAFF_ROLE_ASSIGNED",
      "STAFF_CREATED",
    ]);
    signInAs("mercy.wambui");
    expect((await loadHistoryAction("user_account", 17)).success).toBe(false);
  });

  it("refuse a malformed day range", async () => {
    signInAs("samuel.kariuki");
    expect(
      (await loadAuditPageAction({ fromDay: "2026-11-30", toDay: "2026-11-01" })).success
    ).toBe(false);
  });
});

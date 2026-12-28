import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const fakes = vi.hoisted(() => ({ list: vi.fn(), history: vi.fn() }));
vi.mock("./api", () => ({ createAuditApi: () => fakes }));
import { signInAs } from "@/test/session";
import { loadAuditPageAction, loadHistoryAction } from "./actions";

const page = {
  items: [],
  page: 1,
  pageSize: 20,
  totalItems: 0,
  totalPages: 0,
  totals: { all: 0, today: 0, last7Days: 0 },
};

beforeEach(() => {
  fakes.list.mockReset();
  fakes.history.mockReset();
  fakes.list.mockResolvedValue(page);
});

describe("audit actions", () => {
  it("open the audit log only with backoffice.audit.view", async () => {
    signInAs("ian.mugo");
    expect((await loadAuditPageAction({})).success).toBe(true);
    signInAs("mercy.wambui");
    expect(await loadAuditPageAction({})).toMatchObject({ success: false, data: null });
  });

  it("turns a failed list or history read into a clean failure, not a thrown error", async () => {
    signInAs("samuel.kariuki");
    fakes.list.mockRejectedValue(new Error("reversed day range"));
    expect((await loadAuditPageAction({ fromDay: "2026-11-30", toDay: "2026-11-01" })).success).toBe(
      false
    );
    fakes.history.mockRejectedValue(new Error("403"));
    expect((await loadHistoryAction("user_account", 17)).success).toBe(false);
  });

  it("let a staff manager read a record's history without the audit code itself", async () => {
    signInAs("ian.mugo");
    fakes.history.mockResolvedValue([{ id: 1, action: "STAFF_CREATED" }]);
    const history = await loadHistoryAction("user_account", 17);
    expect(history).toMatchObject({ success: true, data: [{ action: "STAFF_CREATED" }] });
    expect(fakes.history).toHaveBeenCalledWith("user_account", 17);
  });
});

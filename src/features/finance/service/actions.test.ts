import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
/** Each report answers with an empty success and counts the calls that reached the service. */
const service = vi.hoisted(() => ({ calls: [] as string[] }));
vi.mock("./api", () => {
  const answer = (name: string) => async () => {
    service.calls.push(name);
    return { ok: true, data: { name } };
  };
  return {
    financeReportsApi: async () =>
      // Not a thenable: `await` must get the api itself.
      new Proxy(
        {},
        { get: (_target, name) => (name === "then" ? undefined : answer(String(name))) }
      ),
  };
});
import { PERMISSIONS } from "@/lib/auth/catalog";
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { giveCustomRole } from "@/test/custom-role";
import {
  loadEntriesAction,
  loadEntryTotalsAction,
  loadFinanceDashboardAction,
  loadFindingsAction,
  loadHoldsAction,
  loadMerchantBalancesAction,
  loadStatementAction,
} from "./actions";
import {
  defaultBalancesQuery,
  defaultEntriesQuery,
  defaultFindingsQuery,
  defaultHoldsQuery,
} from "./model";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const week = { fromDay: "2026-12-01", toDay: "2026-12-07" };

beforeEach(() => {
  resetMockStore();
  service.calls = [];
});

describe("finance report actions", () => {
  it("let ledger viewers read every report", async () => {
    giveCustomRole("mercy.wambui", [PERMISSIONS.ledgerView]);
    signInAs("mercy.wambui");
    expect((await loadFinanceDashboardAction(week)).success).toBe(true);
    expect((await loadEntriesAction(defaultEntriesQuery())).success).toBe(true);
    expect(
      (
        await loadEntryTotalsAction({
          fromDay: "",
          toDay: "",
          sourceReference: "",
          entryType: "",
          currency: "",
        })
      ).success
    ).toBe(true);
    expect((await loadFindingsAction(defaultFindingsQuery())).success).toBe(true);
    expect(service.calls).toEqual(["dashboard", "entries", "entryTotals", "findings"]);
  });

  it("open balances and holds to payout viewers, and nothing else of the ledger", async () => {
    giveCustomRole("mercy.wambui", [PERMISSIONS.payoutView]);
    signInAs("mercy.wambui");
    expect((await loadMerchantBalancesAction(defaultBalancesQuery())).success).toBe(true);
    expect((await loadHoldsAction(defaultHoldsQuery())).success).toBe(true);
    service.calls = [];
    const statement = await loadStatementAction({ accountId: 1, page: 1, pageSize: 25, ...week });
    expect(statement).toEqual({ success: false, message: "You can't view statements" });
    expect((await loadFinanceDashboardAction(week)).success).toBe(false);
    expect(service.calls).toEqual([]);
  });

  it("refuse anyone without either permission before calling the service", async () => {
    giveCustomRole("mercy.wambui", [PERMISSIONS.collectionView]);
    signInAs("mercy.wambui");
    expect((await loadHoldsAction(defaultHoldsQuery())).success).toBe(false);
    expect((await loadMerchantBalancesAction(defaultBalancesQuery())).success).toBe(false);
    expect(service.calls).toEqual([]);
  });

  it("refuse periods and filters the service would refuse, without calling it", async () => {
    giveCustomRole("mercy.wambui", [PERMISSIONS.ledgerView]);
    signInAs("mercy.wambui");
    expect(
      await loadFinanceDashboardAction({ fromDay: "2025-01-01", toDay: "2026-12-07" })
    ).toEqual({ success: false, message: "Choose at most 366 days" });
    expect((await loadFinanceDashboardAction({ fromDay: "2026-12-07", toDay: "" })).success).toBe(
      false
    );
    expect(
      (await loadHoldsAction({ ...defaultHoldsQuery(), fromDay: "2026-12-07", toDay: "" })).success
    ).toBe(false);
    expect((await loadHoldsAction({ ...defaultHoldsQuery(), pageSize: 500 })).success).toBe(false);
    expect(
      (await loadHoldsAction({ ...defaultHoldsQuery(), organisationId: "42; drop" })).success
    ).toBe(false);
    expect((await loadFindingsAction({ ...defaultFindingsQuery(), status: "ANY" })).success).toBe(
      false
    );
    expect(service.calls).toEqual([]);
  });
});

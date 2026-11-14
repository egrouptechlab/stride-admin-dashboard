import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const sessionApi = vi.hoisted(() => ({ calls: 0 }));
vi.mock("@/lib/api/session-api", async (original) => {
  const actual = await original<typeof import("@/lib/api/session-api")>();
  return {
    ...actual,
    withSessionApi: (async (...args: Parameters<typeof actual.withSessionApi>) => {
      sessionApi.calls += 1;
      return actual.withSessionApi(...args);
    }) as typeof actual.withSessionApi,
  };
});
import { PERMISSIONS } from "@/lib/auth/catalog";
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { giveCustomRole } from "@/test/custom-role";
import { exportRevenueAction, loadRevenueAction } from "./revenue-actions";

// FIN-08 actions: ledger viewers read the report; exporting it needs psp.report.view.

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const PERIOD = { fromDay: "2020-01-01", toDay: "2026-12-31" };

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("reading revenue and costs", () => {
  it("refuses anyone without psp.ledger.view, and a malformed period, before calling the BFF", async () => {
    signInAs("john.doe");
    expect((await loadRevenueAction({ fromDay: "2026-11-01", toDay: "2026-11-14" })).success).toBe(
      false
    );
    signInAs("peter.omondi");
    expect((await loadRevenueAction({ fromDay: "2026-11-14", toDay: "2026-11-01" })).success).toBe(
      false
    );
    expect((await loadRevenueAction({ fromDay: "2025-01-01", toDay: "2026-11-14" })).success).toBe(
      false
    );
    expect(sessionApi.calls).toBe(0);
  });

  it("gives the report with amounts as exact strings", async () => {
    signInAs("samuel.kariuki");
    const reply = await loadRevenueAction({ fromDay: "2026-01-01", toDay: "2026-12-31" });
    expect(reply.success).toBe(true);
    const kes = reply.data!.totals.find((row) => row.currency === "KES")!;
    expect(kes.netRevenue).toMatch(/^-?\d+$/);
    expect(kes.feeDifference).toBe("0");
  });
});

describe("exporting revenue and costs", () => {
  it("needs psp.report.view, checked before calling the BFF", async () => {
    giveCustomRole("lucy.chebet", [PERMISSIONS.ledgerView]);
    signInAs("lucy.chebet");
    const reply = await exportRevenueAction({ fromDay: "2026-01-01", toDay: "2026-12-31" });
    expect(reply.success).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("names the file after the period and lists the rows", async () => {
    signInAs("peter.omondi");
    const reply = await exportRevenueAction({ fromDay: "2026-01-01", toDay: "2026-12-31" });
    if (!reply.success) throw new Error(reply.error);
    expect(reply.filename).toBe("revenue-and-costs-2026-01-01-to-2026-12-31.csv");
    const lines = reply.content.split("\r\n");
    expect(lines[0]).toContain('"Kind"');
    expect(lines.some((line) => line.startsWith('"Collection fee"'))).toBe(true);
    expect(lines.some((line) => line.startsWith('"Provider charge"'))).toBe(true);
  });

  it("refuses a period over a year before calling the BFF", async () => {
    signInAs("peter.omondi");
    const reply = await exportRevenueAction(PERIOD);
    expect(reply.success).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });
});

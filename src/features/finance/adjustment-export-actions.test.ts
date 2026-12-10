import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const loadAdjustments = vi.hoisted(() => vi.fn());
vi.mock("./adjustment-actions", () => ({ loadAdjustmentsPageAction: loadAdjustments }));
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { exportAdjustmentsAction } from "./adjustment-export-actions";
import type { AdjustmentQuery, AdjustmentRow } from "./adjustments";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

const query: AdjustmentQuery = { status: "PENDING_APPROVAL" };

/** An adjustments page of `count` rows, numbered from `first`, of `total` in all. */
const pageOf = (first: number, count: number, total: number, page: number) => ({
  success: true,
  message: "",
  data: {
    items: Array.from({ length: count }, (_, i) => ({
      id: `adj-${first + i}`,
      status: "PENDING_APPROVAL",
      description: `Fix ${first + i}`,
      sourceReference: "REF",
      totalAmount: "100.00",
      currency: "KES",
      lineCount: 2,
      requestedBy: { name: "Mercy" },
      createdAt: "2026-01-01T00:00:00.000Z",
      reversesEntryId: null,
      decidedBy: null,
      decidedAt: null,
      decisionReason: null,
      ledgerEntryId: null,
    })) as AdjustmentRow[],
    page,
    pageSize: 100,
    totalItems: total,
    totalPages: Math.ceil(total / 100),
    totals: {},
  },
});

beforeEach(() => {
  resetMockStore();
  loadAdjustments.mockReset();
});

describe("adjustments export action", () => {
  it("refuses without the ledger and report views", async () => {
    signInAs("john.doe");
    expect(await exportAdjustmentsAction(query)).toMatchObject({ success: false });
    expect(loadAdjustments).not.toHaveBeenCalled();
  });

  it("walks every page of the adjustments into one CSV", async () => {
    signInAs("joseph.mwangi");
    loadAdjustments
      .mockResolvedValueOnce(pageOf(1, 100, 101, 1))
      .mockResolvedValueOnce(pageOf(101, 1, 101, 2));
    const result = await exportAdjustmentsAction(query);
    if (!result.success) throw new Error(result.error);
    expect(result.filename).toMatch(/^adjustments-\d{4}-\d{2}-\d{2}\.csv$/);
    const lines = result.content.split("\r\n");
    expect(lines[0]).toMatch(/^"Adjustment","Reverses","Description"/);
    expect(lines).toHaveLength(102);
    expect(lines[101]).toContain('"Fix 101"');
    expect(loadAdjustments.mock.calls[1][0]).toMatchObject({
      status: "PENDING_APPROVAL",
      page: 2,
      pageSize: 100,
    });
  });
});

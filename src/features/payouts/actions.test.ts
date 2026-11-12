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
import { DEMO_STAFF } from "@/lib/mock-api/seed";
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { loadPayoutAction, loadPayoutsPageAction } from "./actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payout actions (PAY-01)", () => {
  it("refuse without psp.payout.view, before any API call", async () => {
    signInAs("brian.otieno");
    expect(await loadPayoutsPageAction({})).toMatchObject({ success: false, data: null });
    expect(await loadPayoutAction("0193a2c0-5a6b-7c8d-9e0f-1a2b3c4d5e6f")).toMatchObject({
      success: false,
      data: null,
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse a malformed query instead of passing it on", async () => {
    signInAs("mercy.wambui");
    expect((await loadPayoutsPageAction({ rail: "CARRIER_PIGEON" as "B2B" })).success).toBe(false);
    expect(
      (await loadPayoutsPageAction({ sort: { by: "recipient", order: "asc" } } as never)).success
    ).toBe(false);
    expect((await loadPayoutsPageAction({ fromDay: "10/11/2026" })).success).toBe(false);
    expect((await loadPayoutsPageAction({ pageSize: 500 })).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("load a page with totals and keep money as exact strings", async () => {
    signInAs("faith.njeri");
    const page = await loadPayoutsPageAction({ sort: { by: "amount", order: "desc" } });
    expect(page.success).toBe(true);
    const amounts = page.data!.items.map((row) => BigInt(row.amount));
    expect(amounts).toEqual([...amounts].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0)));
    expect(page.data!.items.every((row) => /^\d+$/.test(row.totalDebit))).toBe(true);
    expect(Object.values(page.data!.totals).reduce((a, b) => a + b, 0)).toBe(page.data!.totalItems);
    const failed = await loadPayoutsPageAction({ status: "FAILED" });
    expect(failed.data!.items.every((row) => row.status === "FAILED" && row.failureCode)).toBe(
      true
    );
  });

  it("load one payout with its attempts, hold and screening; null when unknown", async () => {
    signInAs("peter.omondi");
    const reply = await loadPayoutAction("0193a2c0-5a6b-7c8d-9e0f-1a2b3c4d5e6f");
    expect(reply.success).toBe(true);
    expect(reply.data).toMatchObject({
      clientReference: "PAYROLL-NOV-014",
      hold: { reference: expect.stringMatching(/^payout:/), status: "CAPTURED" },
    });
    expect(reply.data!.attempts[0].events.length).toBeGreaterThan(0);
    expect(reply.data!.screening.length).toBeGreaterThan(0);
    expect((await loadPayoutAction("0193ffff-0000-0000-0000-000000000000")).data).toBeNull();
  });
});

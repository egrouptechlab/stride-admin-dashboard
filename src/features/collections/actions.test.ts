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
import {
  loadPaymentsPageAction,
  loadPushesPageAction,
  loadRequestsPageAction,
  lookupReferenceAction,
} from "./actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("collections actions (COL-01, COL-02)", () => {
  it("refuse without psp.collection.view, before any API call", async () => {
    signInAs("john.doe"); // an Admin: no collections access
    expect(await loadRequestsPageAction({})).toMatchObject({ success: false, data: null });
    expect(await loadPaymentsPageAction({})).toMatchObject({ success: false, data: null });
    expect(await lookupReferenceAction(1, "712044963")).toMatchObject({ success: false });
    expect(sessionApi.calls).toBe(0);
  });

  it("load pages of requests and payments for a collections agent", async () => {
    signInAs("faith.njeri");
    const sorted = await loadRequestsPageAction({ sort: { by: "amount", order: "desc" } });
    expect(sorted.success).toBe(true);
    const amounts = sorted.data!.items.map((row) => Number(row.amount));
    expect(amounts.length).toBeGreaterThan(1);
    expect(amounts).toEqual([...amounts].sort((a, b) => b - a));
    const requests = await loadRequestsPageAction({ status: "PENDING" });
    expect(requests.data?.items.map((row) => row.status)).toEqual(["PENDING"]);
    const unposted = await loadPaymentsPageAction({ posted: "no" });
    expect(unposted.data?.items.every((row) => row.ledgerEntryId === null)).toBe(true);
  });

  it("refuse a malformed query instead of passing it on", async () => {
    signInAs("faith.njeri");
    expect(
      (await loadRequestsPageAction({ sort: { by: "payer", order: "asc" } } as never)).success
    ).toBe(false);
    expect((await loadPaymentsPageAction({ source: "SMS" as "C2B" })).success).toBe(false);
    expect((await loadRequestsPageAction({ fromDay: "11/01/2026" })).success).toBe(false);
    expect((await loadRequestsPageAction({ pageSize: 500 })).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse an invalid reference in the portal, without searching", async () => {
    signInAs("faith.njeri");
    expect(await lookupReferenceAction(1, "712 044 964")).toEqual({
      success: false,
      message: "Invalid reference",
      data: null,
    });
    expect(await lookupReferenceAction(1, "123")).toMatchObject({
      success: false,
      message: "A reference code has 6 to 12 digits and doesn't start with 0",
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("find a reference as the customer typed it, within the chosen paybill", async () => {
    signInAs("faith.njeri");
    const found = await lookupReferenceAction(1, "712-044 963");
    expect(found).toMatchObject({
      success: true,
      data: { code: "712044963", status: "CONSUMED", paybill: { shortcode: "400200" } },
    });
  });

  it("say plainly when a valid code isn't on that paybill", async () => {
    signInAs("faith.njeri");
    expect(await lookupReferenceAction(2, "712044963")).toEqual({
      success: false,
      message: "No reference 712 044 963 on paybill 400300",
      data: null,
    });
  });

  it("refuse a paybill that isn't a positive whole number", async () => {
    signInAs("faith.njeri");
    expect((await lookupReferenceAction(0, "712044963")).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("load STK pushes with the payer's number, money cards as exact strings; refuse others", async () => {
    signInAs("john.doe"); // an Admin: no collections access
    expect((await loadPushesPageAction({})).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
    signInAs("faith.njeri");
    expect((await loadPushesPageAction({ status: "lowercase" })).success).toBe(false);
    expect((await loadPushesPageAction({ resultCode: "x y" })).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
    const page = await loadPushesPageAction({ status: "SUCCESS" });
    expect(page.success).toBe(true);
    expect(page.data!.items.every((row) => row.status === "SUCCESS")).toBe(true);
    expect(page.data!.items[0].payerMsisdn).toMatch(/^254\d{9}$/);
    expect(page.data!.money.paid.every((row) => /^\d+$/.test(row.amount))).toBe(true);
  });

  it("give each money list its money cards as exact strings", async () => {
    signInAs("faith.njeri");
    const requests = await loadRequestsPageAction({});
    expect(requests.data!.money.requested[0].amount).toMatch(/^\d+$/);
    const payments = await loadPaymentsPageAction({});
    expect(payments.data!.money.received[0]).toMatchObject({
      feeAmount: expect.stringMatching(/^\d+$/),
    });
  });
});

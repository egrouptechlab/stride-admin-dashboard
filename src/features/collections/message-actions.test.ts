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
import { loadMessagesPageAction } from "./message-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("paybill message actions (COL-03)", () => {
  it("refuse without psp.collection.view, and a malformed query, before any API call", async () => {
    signInAs("john.doe"); // an Admin: no collections access
    expect(await loadMessagesPageAction({})).toMatchObject({ success: false, data: null });
    signInAs("faith.njeri");
    expect((await loadMessagesPageAction({ stage: "WHATEVER" as "VALIDATION" })).success).toBe(
      false
    );
    expect(
      (await loadMessagesPageAction({ sort: { by: "amount", order: "asc" } } as never)).success
    ).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("load a page with the payer's full number, raw amount and decision totals", async () => {
    signInAs("faith.njeri");
    const page = await loadMessagesPageAction({ search: "SJK4M2RT7Q", stage: "CONFIRMATION" });
    expect(page.data?.items[0]).toMatchObject({
      payerNumber: "254711002233",
      rawAmount: "3000",
      billRefRaw: "48291385",
      decision: "SUSPENSE",
    });
    expect(page.data?.totals.SUSPENSE).toBeGreaterThan(0);
  });
});

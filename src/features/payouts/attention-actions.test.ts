import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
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
import { getMockStore, issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { loadAttentionPageAction, retryPayoutAction, statusQueryAction } from "./attention-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const UNKNOWN = "0193a2d1-3e4f-7a5b-8c6d-7e8f9a0b1c23";
const RETRYABLE = "0193a2e8-6b7c-7d8e-9f0a-0b1c2d3e4f56";
const versionOf = (publicId: string) =>
  getMockStore().payout.find((row) => row.public_id === publicId)!.updated_at;
const input = (publicId: string) => ({
  publicId,
  updatedAt: versionOf(publicId),
  idempotencyKey: crypto.randomUUID(),
});

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payouts needing attention actions (PAY-04)", () => {
  it("load the list for payout viewers, with a known reason only", async () => {
    signInAs("john.doe");
    expect((await loadAttentionPageAction({})).success).toBe(false);
    signInAs("samuel.kariuki");
    expect((await loadAttentionPageAction({ reason: "LATE" as "STUCK" })).success).toBe(false);
    expect(sessionApi.calls).toBe(0);
    const page = await loadAttentionPageAction({});
    expect(page.success).toBe(true);
    expect(page.data!.items.length).toBe(3);
  });

  it("refuse status queries and retries without psp.payout.status_query, before any API call", async () => {
    signInAs("samuel.kariuki");
    expect(await statusQueryAction(input(UNKNOWN))).toMatchObject({
      success: false,
      resultCode: 403,
    });
    expect(await retryPayoutAction(input(RETRYABLE))).toMatchObject({
      success: false,
      resultCode: 403,
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse malformed input before any API call", async () => {
    signInAs("mercy.wambui");
    for (const bad of [
      { publicId: "../payouts" },
      { idempotencyKey: "" },
      { updatedAt: undefined },
    ])
      expect(
        (await retryPayoutAction({ ...input(RETRYABLE), ...bad })).success,
        JSON.stringify(bad)
      ).toBe(false);
    expect(sessionApi.calls).toBe(0);
  });

  it("pass the BFF's refusal through: no retry while an attempt is live", async () => {
    signInAs("mercy.wambui");
    const reply = await retryPayoutAction(input(UNKNOWN));
    expect(reply).toMatchObject({ success: false, resultCode: 409 });
    expect(reply.message).toContain("LIVE_ATTEMPT");
  });

  it("run a status query and say what the provider answered", async () => {
    signInAs("mercy.wambui");
    const reply = await statusQueryAction(input(UNKNOWN));
    expect(reply).toMatchObject({ success: true });
    expect(reply.message).toMatch(/paid/i);
  });
});

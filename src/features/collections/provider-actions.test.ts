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
import { setPaybillStatusAction, setProviderStatusAction } from "./provider-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const paybill = (shortcode: string) =>
  getMockStore().collection_account.find((row) => row.shortcode === shortcode)!;
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("provider and paybill actions (COL-06)", () => {
  it("refuse without psp.provider.manage, and without a reason, before any API call", async () => {
    signInAs("samuel.kariuki"); // the CEO reads, changes nothing
    const row = paybill("400200");
    expect(
      await setPaybillStatusAction({
        id: row.id,
        status: "DISABLED",
        reason: "Outage",
        updatedAt: row.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    signInAs("daniel.kiprop");
    expect(
      await setPaybillStatusAction({
        id: row.id,
        status: "DISABLED",
        reason: "x",
        updatedAt: row.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 422, fieldErrors: { reason: "Use at least 3 characters" } });
    expect(sessionApi.calls).toBe(0);
  });

  it("disable a paybill and a provider, passing NO_CHANGE through with its code", async () => {
    signInAs("daniel.kiprop");
    const row = paybill("400300");
    expect(
      await setPaybillStatusAction({
        id: row.id,
        status: "DISABLED",
        reason: "Maintenance",
        updatedAt: row.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
    const provider = getMockStore().payment_provider[1];
    expect(
      await setProviderStatusAction({
        id: provider.id,
        status: "ACTIVE",
        reason: "Already on",
        updatedAt: provider.updated_at,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: false, message: expect.stringContaining("(NO_CHANGE)") });
  });
});

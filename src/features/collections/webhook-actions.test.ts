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
import {
  loadDeadSummaryAction,
  loadWebhooksPageAction,
  resendDeadWebhooksAction,
  resendWebhookAction,
} from "./webhook-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const versionOf = (id: number) =>
  getMockStore().merchant_webhook.find((row) => row.id === id)!.updated_at;
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("webhook actions (COL-05)", () => {
  it("refuse without the permission, before any API call", async () => {
    signInAs("samuel.kariuki");
    expect(
      await resendWebhookAction({ webhookId: 2, updatedAt: versionOf(2), idempotencyKey: key() })
    ).toMatchObject({
      resultCode: 403,
    });
    signInAs("peter.omondi"); // Finance reads collections, resends nothing
    expect(
      await resendDeadWebhooksAction({ merchantId: 5, expectedCount: 1, idempotencyKey: key() })
    ).toMatchObject({
      resultCode: 403,
    });
    expect(await loadDeadSummaryAction(5)).toMatchObject({ success: false });
    signInAs("john.doe"); // an Admin: no collections access
    expect(await loadWebhooksPageAction({})).toMatchObject({ success: false });
    expect(sessionApi.calls).toBe(0);
  });

  it("refuse malformed input in the portal", async () => {
    signInAs("daniel.kiprop");
    expect(
      (await resendWebhookAction({ webhookId: 0, updatedAt: "x", idempotencyKey: key() }))
        .resultCode
    ).toBe(422);
    expect(
      (await resendDeadWebhooksAction({ merchantId: 5, expectedCount: -1, idempotencyKey: key() }))
        .resultCode
    ).toBe(422);
    expect(sessionApi.calls).toBe(0);
  });

  it("let an agent resend one failed webhook", async () => {
    signInAs("faith.njeri");
    expect(
      await resendWebhookAction({ webhookId: 2, updatedAt: versionOf(2), idempotencyKey: key() })
    ).toMatchObject({
      success: true,
    });
    expect(getMockStore().merchant_webhook.find((row) => row.id === 2)!.status).toBe("PENDING");
  });

  it("pass the BFF's refusal through with its code", async () => {
    signInAs("faith.njeri");
    expect(
      await resendWebhookAction({ webhookId: 1, updatedAt: versionOf(1), idempotencyKey: key() })
    ).toMatchObject({
      success: false,
      message: expect.stringContaining("(NOT_RESENDABLE)"),
    });
  });

  it("let a supervisor resend a merchant's dead webhooks, and say when the count changed", async () => {
    signInAs("daniel.kiprop");
    expect((await loadDeadSummaryAction(5)).data).toEqual({
      count: 1,
      webhookUrl: "https://pwani.example/hooks",
    });
    expect(
      await resendDeadWebhooksAction({ merchantId: 5, expectedCount: 3, idempotencyKey: key() })
    ).toMatchObject({
      resultCode: 409,
      message: expect.stringContaining("(COUNT_CHANGED)"),
    });
    expect(
      await resendDeadWebhooksAction({ merchantId: 5, expectedCount: 1, idempotencyKey: key() })
    ).toMatchObject({
      success: true,
    });
  });

  it("load a page of webhooks with its status totals", async () => {
    signInAs("faith.njeri");
    const page = await loadWebhooksPageAction({ status: "DEAD" });
    expect(page.data?.totals).toEqual({ PENDING: 1, DELIVERED: 1, FAILED: 1, DEAD: 2 });
    expect(page.data?.items.map((row) => row.id).sort()).toEqual([4, 5]);
  });
});

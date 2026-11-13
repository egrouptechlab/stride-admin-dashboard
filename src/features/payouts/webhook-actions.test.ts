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
  loadDeadPayoutWebhooksAction,
  loadPayoutWebhooksPageAction,
  resendDeadPayoutWebhooksAction,
  resendPayoutWebhookAction,
} from "./webhook-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const failed = () => getMockStore().payout_webhook.find((row) => row.status === "FAILED")!;
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payout webhook actions (PAY-10)", () => {
  it("refuses reads and writes before an API call when the session lacks the relevant grant", async () => {
    signInAs("john.doe");
    expect(await loadPayoutWebhooksPageAction({})).toMatchObject({ success: false });
    expect(
      await resendPayoutWebhookAction({
        webhookId: failed().id,
        version: "seed-v1",
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    expect(sessionApi.calls).toBe(0);

    signInAs("joseph.mwangi"); // Finance reads payout webhooks, resends nothing
    expect(await loadDeadPayoutWebhooksAction(failed().organisation_id)).toMatchObject({
      success: false,
    });
    expect(
      await resendDeadPayoutWebhooksAction({
        merchantId: failed().organisation_id,
        expectedCount: 1,
        idempotencyKey: key(),
      })
    ).toMatchObject({ resultCode: 403 });
    expect(sessionApi.calls).toBe(0);
  });

  it("validates a version, whole IDs, and idempotency keys before calling the API", async () => {
    signInAs("mercy.wambui");
    expect(
      await resendPayoutWebhookAction({
        webhookId: 0,
        version: "",
        idempotencyKey: "not-a-uuid",
      })
    ).toMatchObject({ resultCode: 422 });
    signInAs("daniel.kiprop");
    expect(
      await resendDeadPayoutWebhooksAction({
        merchantId: 0,
        expectedCount: 0,
        idempotencyKey: "not-a-uuid",
      })
    ).toMatchObject({ resultCode: 422 });
    expect(sessionApi.calls).toBe(0);
  });

  it("lets the COO resend a payout webhook and passes stale refusal codes through", async () => {
    signInAs("mercy.wambui");
    const webhook = failed();
    const page = await loadPayoutWebhooksPageAction({});
    expect(page.data?.items.some((row) => row.id === webhook.id)).toBe(true);
    const version = page.data?.items.find((row) => row.id === webhook.id)?.version;
    expect(version).toBeTruthy();
    expect(
      await resendPayoutWebhookAction({
        webhookId: webhook.id,
        version: version!,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });

    const refreshed = getMockStore().payout_webhook.find((row) => row.id === webhook.id)!;
    expect(refreshed.status).toBe("PENDING");
    expect(
      await resendPayoutWebhookAction({
        webhookId: webhook.id,
        version: "old-version",
        idempotencyKey: key(),
      })
    ).toMatchObject({
      success: false,
      message: expect.stringContaining("(STALE_VERSION)"),
    });
  });

  it("lets only the COO confirm and bulk-resend the expected DEAD count", async () => {
    signInAs("mercy.wambui");
    const dead = getMockStore().payout_webhook.find((row) => row.status === "DEAD")!;
    expect(await loadDeadPayoutWebhooksAction(dead.organisation_id)).toMatchObject({
      success: true,
      data: { count: expect.any(Number) },
    });
    expect(
      await resendDeadPayoutWebhooksAction({
        merchantId: dead.organisation_id,
        expectedCount: 1,
        idempotencyKey: key(),
      })
    ).toMatchObject({ success: true });
  });
});

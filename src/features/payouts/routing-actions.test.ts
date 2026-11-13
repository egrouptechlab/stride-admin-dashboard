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
  createPayoutRouteAction,
  loadPayoutRoutesAction,
  previewPayoutRouteAction,
  setPayoutFundingAccountStatusAction,
  setPayoutProviderStatusAction,
} from "./routing-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payout routing actions (PAY-08)", () => {
  it("requires psp.route.manage for reads, preview, and writes before any API call", async () => {
    signInAs("samuel.kariuki");
    expect((await loadPayoutRoutesAction()).success).toBe(false);
    expect(
      (
        await previewPayoutRouteAction({
          countryCode: "KE",
          destinationType: "MOBILE_MONEY",
          destinationProviderId: 1,
          amount: "25000",
        })
      ).resultCode
    ).toBe(403);
    expect(
      (
        await createPayoutRouteAction({
          countryCode: "KE",
          destinationType: "MOBILE_MONEY",
          rail: "MOBILE_MONEY",
          destinationProviderId: 1,
          payoutAccountId: 1,
          minAmount: "10",
          maxAmount: "150000",
          priority: 10,
          active: true,
          idempotencyKey: key(),
        })
      ).resultCode
    ).toBe(403);
    expect(sessionApi.calls).toBe(0);
  });

  it("validates whole amount bands and status reasons before the API call", async () => {
    signInAs("mercy.wambui");
    const invalidRoute = await createPayoutRouteAction({
      countryCode: "KE",
      destinationType: "MOBILE_MONEY",
      rail: "MOBILE_MONEY",
      destinationProviderId: 1,
      payoutAccountId: 1,
      minAmount: "0",
      maxAmount: "150000.50",
      priority: 10,
      active: true,
      idempotencyKey: key(),
    });
    expect(invalidRoute).toMatchObject({
      success: false,
      resultCode: 422,
      fieldErrors: { minAmount: expect.any(String) },
    });
    const invalidStatus = await setPayoutFundingAccountStatusAction({
      id: 1,
      status: "DISABLED",
      reason: "x",
      version: "1",
      idempotencyKey: key(),
    });
    expect(invalidStatus).toMatchObject({
      success: false,
      resultCode: 422,
      fieldErrors: { reason: expect.any(String) },
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("creates a route and records an audited, versioned funding-account status change", async () => {
    signInAs("mercy.wambui");
    const created = await createPayoutRouteAction({
      countryCode: "KE",
      destinationType: "MOBILE_MONEY",
      rail: "MOBILE_MONEY",
      destinationProviderId: 1,
      payoutAccountId: 1,
      minAmount: "10",
      maxAmount: "150000",
      priority: 5,
      active: true,
      idempotencyKey: key(),
    });
    expect(created).toMatchObject({ success: true, resultCode: 201 });
    const account = getMockStore().payout_account[0];
    const status = await setPayoutFundingAccountStatusAction({
      id: account.id,
      status: "DISABLED",
      reason: "Provider maintenance",
      version: "1",
      idempotencyKey: key(),
    });
    expect(status).toMatchObject({ success: true, resultCode: 200 });
    expect(account.status).toBe("DISABLED");
    expect(getMockStore().audit_log.at(-1)?.new_values).toMatchObject({
      status: "DISABLED",
      reason: "Provider maintenance",
    });
    const provider = getMockStore().payout_provider[0];
    const providerStatus = await setPayoutProviderStatusAction({
      id: provider.id,
      status: "DISABLED",
      reason: "Network maintenance",
      version: "1",
      idempotencyKey: key(),
    });
    expect(providerStatus).toMatchObject({ success: true, resultCode: 200 });
    expect(provider.status).toBe("DISABLED");
  });
});

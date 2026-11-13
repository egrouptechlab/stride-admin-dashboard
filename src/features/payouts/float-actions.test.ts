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
  loadFundingAccountBalancesAction,
  loadFundingAccountsAction,
  queryFundingAccountBalanceAction,
  setFundingAccountThresholdAction,
} from "./float-actions";

const signInAs = (username: string) =>
  cookieStore.get.mockReturnValue({
    value: issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1),
  });
const key = () => crypto.randomUUID();

beforeEach(() => {
  resetMockStore();
  sessionApi.calls = 0;
});

describe("payout float actions (PAY-07)", () => {
  it("allows finance reads and refuses missing payout view before the API call", async () => {
    signInAs("peter.omondi");
    expect((await loadFundingAccountsAction()).success).toBe(true);
    expect((await loadFundingAccountBalancesAction(1)).success).toBe(true);
    signInAs("brian.otieno");
    expect((await loadFundingAccountsAction()).data).toBeNull();
    expect((await loadFundingAccountBalancesAction(1)).data).toBeNull();
    expect(sessionApi.calls).toBe(2);
  });

  it("checks query and threshold grants before calling the API", async () => {
    signInAs("faith.njeri");
    expect(
      (await queryFundingAccountBalanceAction({ id: 1, idempotencyKey: key() })).resultCode
    ).toBe(403);
    expect(
      (
        await setFundingAccountThresholdAction({
          id: 1,
          lowBalanceThreshold: "600000",
          version: "1",
          idempotencyKey: key(),
        })
      ).resultCode
    ).toBe(403);
    expect(sessionApi.calls).toBe(0);
  });

  it("refuses fractional thresholds before the API call", async () => {
    signInAs("mercy.wambui");
    const result = await setFundingAccountThresholdAction({
      id: 1,
      lowBalanceThreshold: "600000.50",
      version: "1",
      idempotencyKey: key(),
    });
    expect(result).toMatchObject({
      success: false,
      resultCode: 422,
      fieldErrors: { lowBalanceThreshold: expect.any(String) },
    });
    expect(sessionApi.calls).toBe(0);
  });

  it("queues a query as pending and updates a threshold with the supplied version and key", async () => {
    signInAs("mercy.wambui");
    const query = await queryFundingAccountBalanceAction({ id: 1, idempotencyKey: key() });
    expect(query).toMatchObject({ success: true, resultCode: 200 });
    expect(getMockStore().pendingPayoutBalanceQueries.get(1)).toBeDefined();

    const edited = await setFundingAccountThresholdAction({
      id: 1,
      lowBalanceThreshold: "600,000",
      version: "1",
      idempotencyKey: key(),
    });
    expect(edited).toMatchObject({ success: true, resultCode: 200 });
    expect(getMockStore().payout_account[0].low_balance_threshold).toBe("600000");
  });

  it("passes stale-version refusals through for the page to refresh", async () => {
    signInAs("mercy.wambui");
    const input = {
      id: 1,
      lowBalanceThreshold: "600000",
      version: "1",
      idempotencyKey: key(),
    };
    expect((await setFundingAccountThresholdAction(input)).success).toBe(true);
    const stale = await setFundingAccountThresholdAction({
      ...input,
      lowBalanceThreshold: "700000",
      idempotencyKey: key(),
    });
    expect(stale).toMatchObject({ resultCode: 409, success: false });
    expect(stale.message).toContain("Changed by someone else");
    expect(stale.message).toContain("Review");
  });
});

import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);
const OPERATOR = "mercy.wambui";
const FINANCE = "peter.omondi";
// The CEO reads every area and changes nothing.
const READ_ONLY = "samuel.kariuki";

type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};
type FundingAccount = {
  id: number;
  identifier_masked: string;
  available_balance: string | null;
  low_balance_threshold: string;
  below_threshold: boolean | null;
  stale: boolean;
  version: string;
  pending_balance_query: { request_id: string; status: string } | null;
};
type FundingAccounts = { items: FundingAccount[]; stale_after_seconds: number };

function call(
  as: string,
  method: ApiRequest["method"],
  path: string,
  routeTemplate: ApiRequest["routeTemplate"],
  extra: { body?: unknown; key?: string } = {}
) {
  return handleMockRequest({
    method,
    path,
    routeTemplate,
    correlationId: "payout-float-test",
    token: tokenFor(as),
    body: extra.body,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply>;
}

const list = (as = OPERATOR) =>
  call(as, "GET", "/payouts/funding-accounts", "/payouts/funding-accounts");

const account = async (id: number, as = OPERATOR) => {
  const reply = await list(as);
  return (reply.data as FundingAccounts).items.find((item) => item.id === id)!;
};

beforeEach(() => resetMockStore());

describe("payout float mock BFF (PAY-07)", () => {
  it("shows exact provider cents, masks identifiers, and flags low and stale balances", async () => {
    const reply = await list(FINANCE);
    expect(reply.resultCode).toBe(200);
    const data = reply.data as FundingAccounts;
    expect(data.stale_after_seconds).toBe(3600);
    expect(data.items).toHaveLength(5);
    expect(data.items.find((item) => item.id === 1)).toMatchObject({
      available_balance: "450000.25",
      low_balance_threshold: "500000",
      below_threshold: true,
      stale: false,
    });
    expect(data.items.find((item) => item.id === 3)).toMatchObject({ stale: true });
    const serialized = JSON.stringify(data);
    expect(serialized).not.toContain("600100");
    expect(serialized).not.toContain("1100223344");
  });

  it("marks reports stale at one hour and keeps a recent report fresh", async () => {
    const balance = getMockStore().payout_account_balance.find(
      (row) => row.payout_account_id === 1
    )!;
    balance.reported_at = new Date(Date.now() - 3_601_000).toISOString();
    expect(await account(1)).toMatchObject({ stale: true });
    balance.reported_at = new Date(Date.now() - 3_599_000).toISOString();
    expect(await account(1)).toMatchObject({ stale: false });
  });

  it("allows finance read-only access but refuses reads without payout view", async () => {
    expect((await list(FINANCE)).resultCode).toBe(200);
    expect((await list("john.doe")).resultCode).toBe(403);
  });

  it("returns balance history newest first and preserves cents", async () => {
    const reply = await call(
      FINANCE,
      "GET",
      "/payouts/funding-accounts/1/balances",
      "/payouts/funding-accounts/:id/balances"
    );
    expect(reply.resultCode).toBe(200);
    expect(reply.data).toMatchObject({
      items: [
        { available_balance: "450000.25", source: "BALANCE_QUERY" },
        { available_balance: "470000.50", source: "STATEMENT" },
      ],
    });
  });

  it("keeps a balance query pending without inventing a provider report", async () => {
    const before = getMockStore().payout_account_balance.length;
    const query = () =>
      call(
        OPERATOR,
        "POST",
        "/payouts/funding-accounts/1/balance-query",
        "/payouts/funding-accounts/:id/balance-query",
        { body: {}, key: "float-query-1" }
      );
    const first = await query();
    const replay = await query();
    expect(first.resultCode).toBe(200);
    expect(first.data).toMatchObject({ status: "PENDING" });
    expect(replay.data).toEqual(first.data);
    expect(getMockStore().payout_account_balance).toHaveLength(before);
    expect(await account(1)).toMatchObject({
      available_balance: "450000.25",
      pending_balance_query: { status: "PENDING" },
    });
  });

  it("requires the query grant and returns pending when a report is already outstanding", async () => {
    const path = "/payouts/funding-accounts/1/balance-query";
    const route = "/payouts/funding-accounts/:id/balance-query";
    expect((await call(READ_ONLY, "POST", path, route, { body: {} })).resultCode).toBe(403);
    expect((await call(OPERATOR, "POST", path, route, { body: {} })).resultCode).toBe(200);
    const duplicate = await call(OPERATOR, "POST", path, route, { body: {} });
    expect(duplicate).toMatchObject({ resultCode: 409, errorCode: "QUERY_PENDING" });
  });

  it("validates threshold whole units and refuses stale versions", async () => {
    const path = "/payouts/funding-accounts/1/threshold";
    const route = "/payouts/funding-accounts/:id/threshold";
    const update = (threshold: string, version: string, key: string, as = OPERATOR) =>
      call(as, "PATCH", path, route, {
        body: { low_balance_threshold: threshold, version },
        key,
      });

    expect((await update("600000.50", "1", "invalid-threshold")).resultCode).toBe(422);
    expect((await update("600000", "1", "threshold-1")).resultCode).toBe(200);
    expect((await update("600000", "1", "threshold-1")).data).toMatchObject({
      low_balance_threshold: "600000",
      version: "2",
    });
    expect(await update("700000", "1", "stale-threshold")).toMatchObject({
      resultCode: 409,
      errorCode: "STALE_VERSION",
    });
    expect((await update("700000", "2", "finance-threshold", FINANCE)).resultCode).toBe(403);
  });
});

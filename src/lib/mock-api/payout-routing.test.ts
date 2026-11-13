import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { handleMockRequest } from "./handlers";
import { DEMO_STAFF } from "./seed";
import { getMockStore, issueMockToken, resetMockStore } from "./store";
import type { ApiRequest } from "../api/transport";

const tokenFor = (username: string) =>
  issueMockToken(DEMO_STAFF.findIndex((staff) => staff.username === username) + 1);
const OPERATOR = "mercy.wambui";

type Reply = Awaited<ReturnType<typeof handleMockRequest>> & {
  errorCode?: string;
  errors?: { field: string; message: string }[];
};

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
    correlationId: "payout-routing-test",
    token: tokenFor(as),
    body: extra.body,
    idempotencyKey: method === "GET" ? undefined : (extra.key ?? crypto.randomUUID()),
  }) as Promise<Reply>;
}

beforeEach(() => resetMockStore());

describe("payout routing mock BFF (PAY-08)", () => {
  it("lists routes, masked funding accounts, and bank rail capabilities", async () => {
    const [routes, options] = await Promise.all([
      call(OPERATOR, "GET", "/payouts/routes", "/payouts/routes"),
      call(OPERATOR, "GET", "/payouts/routes/options", "/payouts/routes/options"),
    ]);
    expect(routes.resultCode).toBe(200);
    expect((routes.data as { items: unknown[] }).items).toHaveLength(7);
    expect(JSON.stringify(routes.data)).not.toContain("600100");
    expect(options.data).toMatchObject({
      banks: [
        { code: "01", pesalink_enabled: true, eft_enabled: true },
        { code: "68", pesalink_enabled: true, eft_enabled: true },
        { code: "11", pesalink_enabled: true, eft_enabled: true },
        { code: "07", pesalink_enabled: false, eft_enabled: true },
      ],
    });
    expect(JSON.stringify(options.data)).not.toContain("1100223344");
  });

  it("previews provider-specific routes before catch-all routes, then uses priority", async () => {
    const store = getMockStore();
    store.payout_route.push({
      ...store.payout_route[0],
      id: 8,
      destination_provider_id: null,
      payout_account_id: 2,
      priority: 1,
    });
    store.payout_route.push({
      ...store.payout_route[0],
      id: 9,
      priority: 5,
    });
    const reply = await call(
      OPERATOR,
      "POST",
      "/payouts/routes/preview",
      "/payouts/routes/preview",
      {
        body: {
          country_code: "KE",
          destination_type: "MOBILE_MONEY",
          destination_provider_id: 1,
          amount: "25000",
        },
      }
    );
    expect(reply.resultCode).toBe(200);
    expect(reply.data).toMatchObject({ route: { id: 9 }, funding_account: { id: 1 } });
  });

  it("validates compatible rails and whole amount bands", async () => {
    const body = {
      country_code: "KE",
      destination_type: "MOBILE_MONEY",
      rail: "PESALINK",
      destination_provider_id: 1,
      payout_account_id: 1,
      min_amount: "1",
      max_amount: "150000",
      priority: 10,
      active: true,
    };
    const reply = await call(OPERATOR, "POST", "/payouts/routes", "/payouts/routes", { body });
    expect(reply).toMatchObject({
      resultCode: 422,
      errors: [expect.objectContaining({ field: "rail" })],
    });
  });

  it("versions route edits and leaves the current route unchanged on a stale write", async () => {
    const route = getMockStore().payout_route[0];
    const path = `/payouts/routes/${route.id}`;
    const template = "/payouts/routes/:id";
    const body = {
      country_code: route.country_code,
      destination_type: route.destination_type,
      rail: route.rail,
      destination_provider_id: route.destination_provider_id,
      payout_account_id: route.payout_account_id,
      min_amount: route.min_amount,
      max_amount: route.max_amount,
      priority: route.priority + 1,
      active: route.active,
      version: "1",
    };
    const updated = await call(OPERATOR, "PATCH", path, template, {
      body,
      key: "route-edit-1",
    });
    expect(updated).toMatchObject({
      resultCode: 200,
      data: { version: "2", priority: body.priority },
    });

    const stale = await call(OPERATOR, "PATCH", path, template, {
      body: { ...body, priority: body.priority + 1 },
      key: "route-edit-stale",
    });
    expect(stale).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });
    expect(route.priority).toBe(body.priority);
  });

  it("requires a reason and current version for status edits, then skips disabled resources", async () => {
    const path = "/payouts/funding-accounts/1/status";
    const template = "/payouts/funding-accounts/:id/status";
    const missingReason = await call(OPERATOR, "PATCH", path, template, {
      body: { status: "DISABLED", version: "1" },
    });
    expect(missingReason.resultCode).toBe(422);

    const disabled = await call(OPERATOR, "PATCH", path, template, {
      body: { status: "DISABLED", reason: "Provider maintenance", version: "1" },
      key: "account-status-1",
    });
    expect(disabled).toMatchObject({ resultCode: 200, data: { status: "DISABLED", version: "2" } });
    const replay = await call(OPERATOR, "PATCH", path, template, {
      body: { status: "DISABLED", reason: "Provider maintenance", version: "1" },
      key: "account-status-1",
    });
    expect(replay.data).toEqual(disabled.data);
    expect(getMockStore().payout_account[0].status).toBe("DISABLED");

    const stale = await call(OPERATOR, "PATCH", path, template, {
      body: { status: "ACTIVE", reason: "Restored", version: "1" },
    });
    expect(stale).toMatchObject({ resultCode: 409, errorCode: "STALE_VERSION" });

    getMockStore().payout_route.push({
      ...getMockStore().payout_route[0],
      id: 8,
      destination_provider_id: null,
      payout_account_id: 2,
      priority: 1,
    });
    const preview = await call(
      OPERATOR,
      "POST",
      "/payouts/routes/preview",
      "/payouts/routes/preview",
      {
        body: {
          country_code: "KE",
          destination_type: "MOBILE_MONEY",
          destination_provider_id: 1,
          amount: "25000",
        },
      }
    );
    expect(preview.data).toMatchObject({ route: { id: 8 }, funding_account: { id: 2 } });
  });

  it("requires psp.route.manage for the list and preview", async () => {
    expect(
      (await call("peter.omondi", "GET", "/payouts/routes", "/payouts/routes")).resultCode
    ).toBe(403);
    expect(
      (
        await call("peter.omondi", "POST", "/payouts/routes/preview", "/payouts/routes/preview", {
          body: {
            country_code: "KE",
            destination_type: "MOBILE_MONEY",
            destination_provider_id: 1,
            amount: "25000",
          },
        })
      ).resultCode
    ).toBe(403);
  });
});

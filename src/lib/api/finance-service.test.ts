import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import { z } from "zod";
import { DirectServiceTransport } from "./collection-service-transport";
import { financeServiceSettings, type MerchantIdentity } from "./finance-service";

const settings = (env: Record<string, string>, identity?: MerchantIdentity) =>
  financeServiceSettings(env as unknown as NodeJS.ProcessEnv, identity);
const transport = new DirectServiceTransport(
  settings({
    FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1/",
    FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
  })
);

const opsTransport = new DirectServiceTransport(
  settings({
    FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1/",
    FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
    FINANCE_SERVICE_OPS_TOKEN: "t0k",
  })
);
const opsRequest = {
  method: "POST" as const,
  path: "/ops/refunds",
  routeTemplate: "/ops/refunds" as const,
  body: {},
  correlationId: "c",
};

const headersOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers as Record<string, string>;
const urlOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  (fetchMock.mock.calls[0] as unknown as [URL])[0].toString();

afterEach(() => vi.unstubAllGlobals());

describe("finance-service transport", () => {
  it("reads reports with the dashboard key only: no identity is ever sent", async () => {
    const fetchMock = vi.fn(async () => new Response('{"payload":{}}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await transport.request(
      {
        method: "GET",
        path: "/reports/health",
        routeTemplate: "/reports/health",
        correlationId: "c",
      },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(urlOf(fetchMock)).toBe("https://finance.test/api/v1/reports/health");
    expect(headers["X-Dashboard-Api-Key"]).toBe("finance-key");
    expect(headers["X-User-Id"]).toBeUndefined();
    expect(headers["X-User-Grants"]).toBeUndefined();
  });

  it("sendsAMerchantsOwnPayoutRequestWithItsIdentity", async () => {
    const merchantTransport = new DirectServiceTransport(
      settings(
        {
          FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1/",
          FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
        },
        { userId: 9, roles: "ROLE_MERCHANT", organisationId: 7 }
      )
    );
    const fetchMock = vi.fn(async () => new Response('{"payload":{}}', { status: 202 }));
    vi.stubGlobal("fetch", fetchMock);
    await merchantTransport.request(
      {
        method: "POST",
        path: "/payouts",
        routeTemplate: "/payouts",
        body: { merchantTransactionId: "mt-1" },
        correlationId: "c",
      },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(headers["X-User-Id"]).toBe("9");
    expect(headers["X-User-Roles"]).toBe("ROLE_MERCHANT");
    expect(JSON.parse(headers["X-User-Grants"])).toEqual({ organisationId: 7 });
    expect(headers["X-Dashboard-Api-Key"]).toBeUndefined();
  });

  it("sendsAMerchantsOwnCollectionPushWithItsIdentity", async () => {
    const merchantTransport = new DirectServiceTransport(
      settings(
        {
          FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1/",
          FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
        },
        { userId: 9, roles: "ROLE_MERCHANT", organisationId: 7 }
      )
    );
    const fetchMock = vi.fn(async () => new Response('{"status":"PENDING"}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await merchantTransport.request(
      {
        method: "POST",
        path: "/collections/push",
        routeTemplate: "/collections/push",
        body: { merchantTransactionId: "mt-1", msisdn: "254700000000" },
        correlationId: "c",
      },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(urlOf(fetchMock)).toBe("https://finance.test/api/v1/collections/push");
    expect(headers["X-User-Id"]).toBe("9");
    expect(headers["X-User-Roles"]).toBe("ROLE_MERCHANT");
    expect(JSON.parse(headers["X-User-Grants"])).toEqual({ organisationId: 7 });
    expect(headers["X-Dashboard-Api-Key"]).toBeUndefined();
  });

  it("readsAMerchantsOwnBalanceWithItsIdentity", async () => {
    const merchantTransport = new DirectServiceTransport(
      settings(
        {
          FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1/",
          FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
        },
        { userId: 9, roles: "ROLE_MERCHANT", organisationId: 7 }
      )
    );
    const fetchMock = vi.fn(async () => new Response('{"payload":[]}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await merchantTransport.request(
      { method: "GET", path: "/balance", routeTemplate: "/balance", correlationId: "c" },
      z.unknown()
    );
    expect(JSON.parse(headersOf(fetchMock)["X-User-Grants"])).toEqual({ organisationId: 7 });
  });

  it("reportsStayReadOnly: a write to a report route is refused before a request is made", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      transport.request(
        {
          method: "POST",
          path: "/reports/holds",
          routeTemplate: "/reports/holds",
          body: {},
          correlationId: "c",
        },
        z.unknown()
      )
    ).rejects.toThrow("Lookups against finance-service are read-only");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reportsStillUseTheDashboardKey: no ops token is sent even when an actor is set", async () => {
    const fetchMock = vi.fn(async () => new Response('{"payload":{}}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await opsTransport.request(
      {
        method: "GET",
        path: "/reports/health",
        routeTemplate: "/reports/health",
        correlationId: "c",
        actorId: 42,
      },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(headers["X-Dashboard-Api-Key"]).toBe("finance-key");
    expect(headers["X-Finance-Ops-Token"]).toBeUndefined();
    expect(headers["X-User-Id"]).toBeUndefined();
  });

  it("anOpsRouteSendsTheOpsTokenAndTheActor", async () => {
    const fetchMock = vi.fn(async () => new Response('{"payload":{}}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await opsTransport.request({ ...opsRequest, actorId: 42 }, z.unknown());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const headers = headersOf(fetchMock);
    expect(headers["X-Finance-Ops-Token"]).toBe("t0k");
    expect(headers["X-User-Id"]).toBe("42");
    expect(headers["X-Dashboard-Api-Key"]).toBeUndefined();
    expect(headers["X-User-Grants"]).toBeUndefined();
    expect(headers["X-User-Roles"]).toBeUndefined();
  });

  it("platformPaymentRoutesAreOpsRoutes", async () => {
    const fetchMock = vi.fn(async () => new Response('{"payload":{}}', { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await opsTransport.request(
      {
        method: "POST",
        path: "/ops/platform-payments/6f1c0a52-3f0e-4a57-9a58-0d4f6e2d9b11/approve",
        routeTemplate: "/ops/platform-payments/:paymentId/approve",
        body: {},
        correlationId: "c",
        actorId: 42,
      },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(headers["X-Finance-Ops-Token"]).toBe("t0k");
    expect(headers["X-User-Id"]).toBe("42");
    expect(headers["X-Dashboard-Api-Key"]).toBeUndefined();
  });

  it("anOpsRouteWithoutAnActorIsRefusedBeforeFetch", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(opsTransport.request(opsRequest, z.unknown())).rejects.toThrow(
      "acting user is required"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("anOpsRouteWithoutTheTokenIsRefused", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const tokenless = new DirectServiceTransport(
      settings({
        FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1",
        FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
      })
    );
    await expect(tokenless.request({ ...opsRequest, actorId: 42 }, z.unknown())).rejects.toThrow(
      "FINANCE_SERVICE_OPS_TOKEN is not set"
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses to call without a key rather than sending an empty one", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const keyless = new DirectServiceTransport(
      settings({ FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1" })
    );
    await expect(
      keyless.request(
        {
          method: "GET",
          path: "/reports/health",
          routeTemplate: "/reports/health",
          correlationId: "c",
        },
        z.unknown()
      )
    ).rejects.toThrow("FINANCE_SERVICE_DASHBOARD_API_KEY is not set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("keeps a ledger amount sent as a JSON number exact instead of rounding it", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response('{"payload":{"balance":12345678901234567.89,"accountId":7}}', {
            status: 200,
          })
      )
    );
    const body = await transport.request(
      {
        method: "GET",
        path: "/reports/accounts",
        routeTemplate: "/reports/accounts",
        correlationId: "c",
      },
      z.object({ payload: z.object({ balance: z.string(), accountId: z.number() }) })
    );
    expect(body.payload).toEqual({ balance: "12345678901234567.89", accountId: 7 });
  });

  it("passes the service's 401 through in its own words, with its code", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            '{"resultCode":401,"success":false,"message":"Invalid X-Dashboard-Api-Key.","errorCode":"UNAUTHORIZED"}',
            { status: 401 }
          )
      )
    );
    await expect(
      transport.request(
        {
          method: "GET",
          path: "/reports/float",
          routeTemplate: "/reports/float",
          correlationId: "c",
        },
        z.unknown()
      )
    ).rejects.toMatchObject({
      status: 401,
      message: "Invalid X-Dashboard-Api-Key. (UNAUTHORIZED)",
    });
  });
});

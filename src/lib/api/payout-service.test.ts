import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import { z } from "zod";
import { DirectServiceTransport } from "./collection-service-transport";
import { payoutServiceSettings } from "./payout-service";

const transport = new DirectServiceTransport(
  payoutServiceSettings({
    PAYOUT_SERVICE_BASE_URL: "http://payout.test/api/v1/",
    PAYOUT_SERVICE_ORGANISATION_ID: "1001",
    PAYOUT_SERVICE_DASHBOARD_API_KEY: "payout-key",
  } as unknown as NodeJS.ProcessEnv)
);

const reply = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const headersOf = (fetchMock: ReturnType<typeof vi.fn>) =>
  (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers as Record<string, string>;

afterEach(() => vi.unstubAllGlobals());

describe("payout-service transport", () => {
  it("never posts to /payout: that would send real money", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      transport.request(
        { method: "POST", path: "/payout", routeTemplate: "/payout", body: {}, correlationId: "c" },
        z.unknown()
      )
    ).rejects.toThrow("Lookups against payout-service are read-only");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("poses as the resolved merchant, overriding the configured identity", async () => {
    const merchantTransport = new DirectServiceTransport(
      payoutServiceSettings(
        {
          PAYOUT_SERVICE_BASE_URL: "http://payout.test/api/v1/",
          PAYOUT_SERVICE_ORGANISATION_ID: "1001",
          PAYOUT_SERVICE_DASHBOARD_API_KEY: "payout-key",
        } as unknown as NodeJS.ProcessEnv,
        { userId: 9, roles: "ROLE_MERCHANT", organisationId: 7 }
      )
    );
    const fetchMock = vi.fn(async () => reply(200, { content: [], totalElements: 0 }));
    vi.stubGlobal("fetch", fetchMock);
    await merchantTransport.request(
      { method: "GET", path: "/payout", routeTemplate: "/payout", correlationId: "c" },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(headers["X-User-Id"]).toBe("9");
    expect(JSON.parse(headers["X-User-Grants"])).toEqual({ organisationId: 7, roleGrants: [] });
  });

  it("reads payouts with the gateway's identity headers, roleGrants included", async () => {
    const fetchMock = vi.fn(async () => reply(200, { content: [], totalElements: 0 }));
    vi.stubGlobal("fetch", fetchMock);
    await transport.request(
      { method: "GET", path: "/payout", routeTemplate: "/payout", correlationId: "c" },
      z.unknown()
    );
    const headers = headersOf(fetchMock);
    expect(JSON.parse(headers["X-User-Grants"])).toEqual({ organisationId: 1001, roleGrants: [] });
    expect(headers["X-Dashboard-Api-Key"]).toBeUndefined();
  });

  it("sends the dashboard key to /ops and /config, and keeps amounts exact", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response('{"payload":{"content":[{"amount":1500.50}],"totalElements":1}}', {
          status: 200,
        })
    );
    vi.stubGlobal("fetch", fetchMock);
    const body = await transport.request(
      {
        method: "GET",
        path: "/ops/payouts/unknown",
        routeTemplate: "/ops/payouts/unknown",
        correlationId: "c",
      },
      z.unknown()
    );
    expect(headersOf(fetchMock)["X-Dashboard-Api-Key"]).toBe("payout-key");
    expect(headersOf(fetchMock)["X-User-Id"]).toBeUndefined();
    expect(String((fetchMock.mock.calls[0] as unknown as [URL])[0])).toBe(
      "http://payout.test/api/v1/ops/payouts/unknown"
    );
    expect(body).toEqual({ payload: { content: [{ amount: "1500.50" }], totalElements: 1 } });
  });

  it("keeps the ops reports' charge amounts and totals exact, beyond 2^53", async () => {
    const fetchMock = vi.fn(
      async () =>
        new Response(
          '{"payload":{"content":[{"amount":100.00,"customerCharges":12.50,' +
            '"merchantCharges":90071992547409931.25,"baseAmount":1000.00}],' +
            '"totals":[{"currency":"KES","totalAmount":90071992547409931.25}]}}',
          { status: 200 }
        )
    );
    vi.stubGlobal("fetch", fetchMock);
    const body = await transport.request(
      {
        method: "GET",
        path: "/ops/payouts/charges",
        routeTemplate: "/ops/payouts/charges",
        correlationId: "c",
      },
      z.unknown()
    );
    expect(body).toEqual({
      payload: {
        content: [
          {
            amount: "100.00",
            customerCharges: "12.50",
            merchantCharges: "90071992547409931.25",
            baseAmount: "1000.00",
          },
        ],
        totals: [{ currency: "KES", totalAmount: "90071992547409931.25" }],
      },
    });
  });

  it("names payout-service when its address isn't set", async () => {
    const unset = new DirectServiceTransport(
      payoutServiceSettings({} as unknown as NodeJS.ProcessEnv)
    );
    await expect(
      unset.request(
        { method: "GET", path: "/payout", routeTemplate: "/payout", correlationId: "c" },
        z.unknown()
      )
    ).rejects.toThrow("PAYOUT_SERVICE_BASE_URL is not set");
  });

  it("takes plain HTTP, and an address without a scheme as HTTP", () => {
    const base = (value: string) =>
      payoutServiceSettings({ PAYOUT_SERVICE_BASE_URL: value } as unknown as NodeJS.ProcessEnv)
        .baseUrl;
    expect(base("http://10.0.0.5:8081/api/v1/")).toBe("http://10.0.0.5:8081/api/v1");
    expect(base(" localhost:8081/api/v1 ")).toBe("http://localhost:8081/api/v1");
    expect(base("https://payout.example/api/v1")).toBe("https://payout.example/api/v1");
  });
});

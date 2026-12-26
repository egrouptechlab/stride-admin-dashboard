import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { z } from "zod";
import { readFileSync } from "node:fs";
import {
  CollectionServiceTransport,
  collectionServiceSettings,
  EXACT_KEYS,
} from "./collection-service-transport";
import { ApiTransportError } from "./live-transport";
import type { ApiRouteTemplate } from "./transport";

const transport = new CollectionServiceTransport(
  collectionServiceSettings({
    COLLECTION_SERVICE_BASE_URL: "http://collection.test/api/v1",
    COLLECTION_SERVICE_TIMEOUT_MS: "1000",
    COLLECTION_SERVICE_DASHBOARD_API_KEY: "dash-key",
  } as unknown as NodeJS.ProcessEnv)
);

const reply = (status: number, body: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), { status });

afterEach(() => vi.unstubAllGlobals());

describe("CollectionServiceTransport writes", () => {
  it("sends a /config write as JSON with the dashboard key and no identity headers", async () => {
    const fetchMock = vi.fn(async () => reply(200, { success: true, payload: { id: 9 } }));
    vi.stubGlobal("fetch", fetchMock);
    const result = await transport.request(
      {
        method: "POST",
        path: "/config/merchants/1/services",
        routeTemplate: "/config/merchants/:id/services",
        body: { serviceCode: "SALES", minAmount: "10", maxAmount: "150000" },
        correlationId: "c-1",
      },
      z.object({ payload: z.object({ id: z.number() }) })
    );
    expect(result.payload.id).toBe(9);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [URL, RequestInit];
    expect(String(url)).toBe("http://collection.test/api/v1/config/merchants/1/services");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toEqual({
      serviceCode: "SALES",
      minAmount: "10",
      maxAmount: "150000",
    });
    const headers = init.headers as Record<string, string>;
    expect(headers["X-Dashboard-Api-Key"]).toBe("dash-key");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(headers["X-User-Id"]).toBeUndefined();
  });

  it("sends a /suspense write with both the dashboard key and the acting user", async () => {
    const fetchMock = vi.fn(async () => reply(200, { success: true, payload: { caseId: 4 } }));
    vi.stubGlobal("fetch", fetchMock);
    await transport.request(
      {
        method: "POST",
        path: "/suspense/cases/4/approve",
        routeTemplate: "/suspense/cases/:caseId/approve",
        correlationId: "c-2",
        actorId: 11,
      },
      z.object({ payload: z.object({ caseId: z.number() }) })
    );
    const headers = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers as Record<
      string,
      string
    >;
    expect(headers["X-Dashboard-Api-Key"]).toBe("dash-key");
    expect(headers["X-User-Id"]).toBe("11");
  });

  it("reads a merchant's own collections with its resolved identity, not the dashboard key", async () => {
    const merchantTransport = new CollectionServiceTransport(
      collectionServiceSettings(
        {
          COLLECTION_SERVICE_BASE_URL: "http://collection.test/api/v1",
          COLLECTION_SERVICE_DASHBOARD_API_KEY: "dash-key",
        } as unknown as NodeJS.ProcessEnv,
        { userId: 9, roles: "ROLE_MERCHANT", organisationId: 7 }
      )
    );
    const fetchMock = vi.fn(async () => reply(200, { success: true, payload: { content: [] } }));
    vi.stubGlobal("fetch", fetchMock);
    await merchantTransport.request(
      { method: "GET", path: "/payments/c2b", routeTemplate: "/payments/c2b", correlationId: "c" },
      z.unknown()
    );
    const headers = (fetchMock.mock.calls[0] as unknown as [URL, RequestInit])[1].headers as Record<
      string,
      string
    >;
    expect(headers["X-User-Id"]).toBe("9");
    expect(JSON.parse(headers["X-User-Grants"])).toEqual({ organisationId: 7 });
    expect(headers["X-Dashboard-Api-Key"]).toBeUndefined();
  });

  it("never writes outside /config: a POST to /charge would start a payment", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(
      transport.request(
        {
          method: "POST",
          path: "/charge",
          routeTemplate: "/charge" as ApiRouteTemplate,
          body: {},
          correlationId: "c",
        },
        z.unknown()
      )
    ).rejects.toThrow("read-only");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts a 204 with no body for a delete", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => reply(204, undefined))
    );
    await expect(
      transport.request(
        {
          method: "DELETE",
          path: "/config/fee-plans/1/tiers/2",
          routeTemplate: "/config/fee-plans/:id/tiers/:tierId",
          correlationId: "c",
        },
        z.unknown()
      )
    ).resolves.toBeUndefined();
  });

  it("keeps a refusal's body so the form can show the service's field errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        reply(400, {
          resultCode: 400,
          success: false,
          message: "Invalid input format.",
          errors: { merchantCode: "must match" },
          errorCode: "VALIDATION_FAILED",
        })
      )
    );
    const error = await transport
      .request(
        {
          method: "PATCH",
          path: "/config/merchants/1",
          routeTemplate: "/config/merchants/:id",
          body: { merchantCode: "x", industryMcc: "1" },
          correlationId: "c",
        },
        z.unknown()
      )
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(ApiTransportError);
    expect((error as ApiTransportError).status).toBe(400);
    expect((error as ApiTransportError).message).toBe("Invalid input format. (VALIDATION_FAILED)");
    expect(JSON.parse((error as ApiTransportError).body!).errors).toEqual({
      merchantCode: "must match",
    });
  });
});

describe("CollectionServiceTransport amounts", () => {
  it("keeps the charge report's amounts as exact decimal strings", async () => {
    const body =
      '{"success":true,"payload":{"records":[{"baseAmount":1.00,"amount":0.10}],' +
      '"totals":[{"currencyCode":"KES","totalAmount":12500.50}]}}';
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(body, { status: 200 }))
    );
    const result = await transport.request(
      {
        method: "GET",
        path: "/reports/payment-request-charges",
        routeTemplate: "/reports/payment-request-charges" as ApiRouteTemplate,
        correlationId: "corr-3",
      },
      z.unknown()
    );
    expect(result).toEqual({
      success: true,
      payload: {
        records: [{ baseAmount: "1.00", amount: "0.10" }],
        totals: [{ currencyCode: "KES", totalAmount: "12500.50" }],
      },
    });
  });
});

describe("CollectionServiceTransport exact keys", () => {
  it("keeps every field the Collections schemas read as an exact decimal", () => {
    const fields = ["service", "config"].flatMap((folder) =>
      [
        ...readFileSync(`src/features/collections/${folder}/schemas.ts`, "utf8").matchAll(
          /\b(\w+): (?:amount|exact)\b/g
        ),
      ].map((match) => match[1])
    );
    expect(fields.length).toBeGreaterThan(10);
    expect(fields.filter((field) => !EXACT_KEYS.has(field))).toEqual([]);
  });
});

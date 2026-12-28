import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { z } from "zod";
import {
  dashboardReply,
  IdentityRoutedTransport,
  IdentityTransport,
  identityTransport,
} from "./identity-transport";
import { ApiTransportError } from "./live-transport";
import type { ApiRouteTemplate, ApiTransport } from "./transport";

const envelope = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ resultCode: status, success: true, message: "OK", data }), {
    status,
  });

afterEach(() => vi.unstubAllGlobals());

describe("IdentityTransport", () => {
  it("keeps data keys: status totals and stored audit values are not renamed", () => {
    const reply = dashboardReply({
      success: true,
      data: {
        totals: { ACTIVE: 2, KYB_IN_REVIEW: 1, last7Days: 4 },
        items: [
          {
            createdBy: { id: 1 },
            oldValues: { tradingName: "Acme", STATUS: "A" },
            newValues: { tradingName: "Acme Ltd" },
            counts: { PENDING: 1 },
          },
        ],
      },
    }) as { data: Record<string, unknown> };
    expect(reply.data.totals).toEqual({ ACTIVE: 2, KYB_IN_REVIEW: 1, last7Days: 4 });
    expect(reply.data.items).toEqual([
      {
        created_by: { id: 1 },
        old_values: { tradingName: "Acme", STATUS: "A" },
        new_values: { tradingName: "Acme Ltd" },
        counts: { PENDING: 1 },
      },
    ]);
  });

  it("uses identity's auth path and converts current-user fields for the dashboard", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(
      envelope({
        user: {
          id: 7,
          userType: "STAFF",
          firstName: "Amina",
          lastName: "Njeri",
          email: "a@example.test",
        },
        roles: ["STAFF_ADMIN"],
        grants: [{ permissionCode: "backoffice.staff.manage" }],
      })
    );
    vi.stubGlobal("fetch", fetchSpy);
    const reply = await new IdentityTransport("http://localhost:8080/api/v1").request(
      {
        method: "GET",
        path: "/auth/me",
        routeTemplate: "/auth/me",
        correlationId: "test",
        token: "token",
      },
      z.object({
        data: z.object({
          user: z.object({ first_name: z.string(), user_type: z.string() }),
          grants: z.array(z.object({ permissionCode: z.string() })),
        }),
      })
    );
    expect(reply.data.user.first_name).toBe("Amina");
    expect(reply.data.grants[0].permissionCode).toBe("backoffice.staff.manage");
    expect(String(fetchSpy.mock.calls[0][0])).toBe("http://localhost:8080/api/v1/identity/auth/me");
  });

  it("sends camelCase writes and keeps paging metadata", async () => {
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        envelope({
          items: [{ firstName: "Amina", updatedAt: "2026-12-12T00:00:00Z" }],
          page: 1,
          pageSize: 25,
          totalItems: 1,
          totalPages: 1,
          totals: { ACTIVE: 1 },
        })
      )
      .mockResolvedValueOnce(envelope({ id: 7, firstName: "Amina" }));
    vi.stubGlobal("fetch", fetchSpy);
    const transport = new IdentityTransport("http://localhost:8080/api/v1");
    const page = await transport.request(
      { method: "GET", path: "/users", routeTemplate: "/users", correlationId: "test" },
      z.object({
        data: z.object({
          pageSize: z.number(),
          items: z.array(z.object({ first_name: z.string() })),
        }),
      })
    );
    expect(page.data.pageSize).toBe(25);
    expect(page.data.items[0].first_name).toBe("Amina");
    await transport.request(
      {
        method: "PATCH",
        path: "/users/7",
        routeTemplate: "/users/:id",
        correlationId: "test",
        body: { first_name: "Amina", updated_at: "2026-12-12T00:00:00Z" },
      },
      z.object({ success: z.boolean() })
    );
    expect(JSON.parse((fetchSpy.mock.calls[1][1] as RequestInit).body as string)).toEqual({
      firstName: "Amina",
      updatedAt: "2026-12-12T00:00:00Z",
    });
  });

  it("treats an identity 204 as a successful empty write", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const reply = await new IdentityTransport("http://localhost:8080/api/v1").request(
      {
        method: "DELETE",
        path: "/merchants/2/users/3",
        routeTemplate: "/merchants/:id/users/:userId",
        correlationId: "test",
      },
      z.object({ success: z.boolean(), data: z.null() })
    );
    expect(reply.success).toBe(true);
  });

  it("sends the submission's idempotency key on writes", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(envelope({ id: 7 }, 201));
    vi.stubGlobal("fetch", fetchSpy);
    await new IdentityTransport("http://localhost:8080/api/v1").request(
      {
        method: "POST",
        path: "/users",
        routeTemplate: "/users",
        correlationId: "test",
        idempotencyKey: "key-1",
        body: { first_name: "Amina" },
      },
      z.object({ success: z.boolean() })
    );
    const headers = (fetchSpy.mock.calls[0][1] as RequestInit).headers as Record<string, string>;
    expect(headers["Idempotency-Key"]).toBe("key-1");
  });

  it("moves logout's allDevices to the query", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchSpy);
    await new IdentityTransport("http://localhost:8080/api/v1").request(
      {
        method: "POST",
        path: "/auth/logout",
        routeTemplate: "/auth/logout",
        correlationId: "test",
        body: { refreshToken: "r", allDevices: true },
      },
      z.object({ success: z.boolean() })
    );
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      "http://localhost:8080/api/v1/identity/auth/logout?allDevices=true"
    );
    expect(JSON.parse((fetchSpy.mock.calls[0][1] as RequestInit).body as string)).toEqual({
      refreshToken: "r",
    });
  });

  it("leaves updated_at out of writes identity doesn't version, and keeps it where it does", async () => {
    const fetchSpy = vi.fn().mockImplementation(async () => envelope({ id: 1 }));
    vi.stubGlobal("fetch", fetchSpy);
    const transport = new IdentityTransport("http://localhost:8080/api/v1");
    const send = (
      routeTemplate: ApiRouteTemplate,
      path: string,
      method: "POST" | "PATCH",
      body: unknown
    ) =>
      transport.request(
        { method, path, routeTemplate, correlationId: "test", idempotencyKey: "k", body },
        z.object({ success: z.boolean() })
      );
    const sentBody = (call: number) =>
      JSON.parse((fetchSpy.mock.calls[call][1] as RequestInit).body as string);
    const version = "2026-12-14T06:00:00Z";

    await send("/merchants/:id/kyb", "/merchants/7/kyb", "POST", {
      decision: "APPROVE",
      reason: null,
      updated_at: version,
    });
    await send(
      "/merchants/:id/documents/:docId/review",
      "/merchants/7/documents/3/review",
      "POST",
      {
        decision: "ACCEPTED",
        reason: null,
        updated_at: version,
      }
    );
    await send("/merchants/:id", "/merchants/7", "PATCH", { website: null, updated_at: version });
    await send("/merchants/:id/api-clients/:clientId", "/merchants/7/api-clients/2", "PATCH", {
      name: "ERP",
      access_token_ttl_seconds: 3600,
      updated_at: version,
    });
    await send(
      "/merchants/:id/api-clients/:clientId/status",
      "/merchants/7/api-clients/2/status",
      "POST",
      { action: "SUSPEND", reason: "Leaked", updated_at: version }
    );
    await send("/merchants/:id/users/:userId", "/merchants/7/users/4", "PATCH", {
      roles: ["MERCHANT_VIEWER"],
      updated_at: version,
    });

    expect(sentBody(0)).toEqual({ decision: "APPROVE", reason: null });
    expect(sentBody(1)).toEqual({ decision: "ACCEPTED", reason: null });
    expect(sentBody(2)).toEqual({ website: null });
    expect(sentBody(3)).toEqual({ name: "ERP", accessTokenTtlSeconds: 3600 });
    expect(sentBody(4)).toEqual({ action: "SUSPEND", reason: "Leaked" });
    // Merchant users carry a version in identity: it still goes.
    expect(sentBody(5)).toEqual({ roles: ["MERCHANT_VIEWER"], updatedAt: version });
  });

  it("serves reference delivery under identity's own path", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(envelope({ kind: "CURRENCY", code: "KES" }));
    vi.stubGlobal("fetch", fetchSpy);
    await new IdentityTransport("http://localhost:8080/api/v1").request(
      {
        method: "POST",
        path: "/reference/currencies/KES/deliver",
        routeTemplate: "/reference/currencies/:code/deliver",
        correlationId: "test",
      },
      z.object({ success: z.boolean() })
    );
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      "http://localhost:8080/api/v1/identity/reference/currencies/KES/deliver"
    );
  });

  it("routes a merchant resync to identity-service", async () => {
    const fetchSpy = vi.fn().mockResolvedValue(envelope({ organisation_id: 42, results: {} }));
    vi.stubGlobal("fetch", fetchSpy);
    await new IdentityTransport("http://localhost:8080/api/v1").request(
      {
        method: "POST",
        path: "/merchants/42/resync",
        routeTemplate: "/merchants/:id/resync",
        correlationId: "test",
      },
      z.object({ success: z.boolean() })
    );
    expect(String(fetchSpy.mock.calls[0][0])).toBe(
      "http://localhost:8080/api/v1/merchants/42/resync"
    );
  });

  it("sends a merchant resync to identity, not the other transport", async () => {
    const identity: ApiTransport = { request: vi.fn().mockResolvedValue("identity") };
    const fallback: ApiTransport = { request: vi.fn() };
    const routed = new IdentityRoutedTransport(identity, fallback);
    await routed.request(
      {
        method: "POST",
        path: "/x",
        routeTemplate: "/merchants/:id/resync",
        correlationId: "t",
      },
      z.unknown()
    );
    expect(identity.request).toHaveBeenCalledTimes(1);
    expect(fallback.request).not.toHaveBeenCalled();
  });

  it("sends a merchant portal-access change to identity, not the other transport", async () => {
    const identity: ApiTransport = { request: vi.fn().mockResolvedValue("identity") };
    const fallback: ApiTransport = { request: vi.fn() };
    const routed = new IdentityRoutedTransport(identity, fallback);
    await routed.request(
      {
        method: "POST",
        path: "/x",
        routeTemplate: "/merchants/:id/users/:userId/portal-access",
        correlationId: "t",
      },
      z.unknown()
    );
    expect(identity.request).toHaveBeenCalledTimes(1);
    expect(fallback.request).not.toHaveBeenCalled();
  });

  it("reports a non-JSON failure as an HTTP error with its status", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("<html>", { status: 502 })));
    const failure = await new IdentityTransport("http://localhost:8080/api/v1")
      .request(
        { method: "GET", path: "/users", routeTemplate: "/users", correlationId: "test" },
        z.object({ success: z.boolean() })
      )
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(ApiTransportError);
    expect(failure).toMatchObject({ kind: "http", status: 502 });
  });

  it("leaves merchant setup routes to the other transport", async () => {
    const identity: ApiTransport = { request: vi.fn() };
    const fallback: ApiTransport = { request: vi.fn().mockResolvedValue("fallback") };
    const routed = new IdentityRoutedTransport(identity, fallback);
    const schema = z.unknown();
    for (const routeTemplate of [
      "/merchants/:id/collection",
      "/merchants/:id/payout",
      "/merchants/:id/features",
    ] as const)
      await routed.request(
        { method: "GET", path: "/x", routeTemplate, correlationId: "t" },
        schema
      );
    expect(identity.request).not.toHaveBeenCalled();
    expect(fallback.request).toHaveBeenCalledTimes(3);
  });

  it("sends the audit log routes to identity", async () => {
    const identity: ApiTransport = { request: vi.fn().mockResolvedValue("identity") };
    const fallback: ApiTransport = { request: vi.fn() };
    const routed = new IdentityRoutedTransport(identity, fallback);
    for (const routeTemplate of ["/audit-logs", "/audit-logs/options", "/audit-logs/:id"] as const)
      await routed.request(
        { method: "GET", path: "/x", routeTemplate, correlationId: "t" },
        z.unknown()
      );
    expect(identity.request).toHaveBeenCalledTimes(3);
    expect(fallback.request).not.toHaveBeenCalled();
  });

  it("refuses a base URL that is not HTTP(S)", () => {
    expect(() => identityTransport({ IDENTITY_API_BASE_URL: "localhost:8080" } as never)).toThrow(
      /IDENTITY_API_BASE_URL/
    );
  });
});

import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { z } from "zod";
import { HybridApiTransport, parseLiveRoutes, type MockSessionBridge } from "./hybrid-transport";
import { createPortalApiClient } from "./portal-client";
import type { ApiRequest, ApiTransport } from "./transport";

const ok = z.object({ success: z.boolean() });

function transport(): ApiTransport & { calls: ApiRequest<unknown>[] } {
  const calls: ApiRequest<unknown>[] = [];
  return {
    calls,
    async request<T>(request: ApiRequest<unknown>, schema: z.ZodType<T>) {
      calls.push(request);
      return schema.parse({ success: true });
    },
  };
}

function bridge(): MockSessionBridge & { forgotten: string[] } {
  const forgotten: string[] = [];
  return {
    forgotten,
    mockToken: async (liveToken) => (liveToken === "live-token" ? "mock-token" : undefined),
    forget: (liveToken) => void forgotten.push(liveToken),
  };
}

const request = (
  routeTemplate: ApiRequest<unknown>["routeTemplate"],
  token?: string
): ApiRequest<unknown> => ({
  method: routeTemplate.startsWith("/auth/") && routeTemplate !== "/auth/me" ? "POST" : "GET",
  path: routeTemplate,
  routeTemplate,
  token,
  correlationId: "hybrid-test",
});

describe("HybridApiTransport", () => {
  it("sends live routes to the backend with the backend's token", async () => {
    const live = transport();
    const mock = transport();
    const hybrid = new HybridApiTransport(live, mock, parseLiveRoutes("/auth"), bridge());

    await hybrid.request(request("/auth/me", "live-token"), ok);

    expect(live.calls).toHaveLength(1);
    expect(live.calls[0].token).toBe("live-token");
    expect(mock.calls).toHaveLength(0);
  });

  it("sends other routes to the mock with the bridged token", async () => {
    const live = transport();
    const mock = transport();
    const hybrid = new HybridApiTransport(live, mock, parseLiveRoutes("/auth"), bridge());

    await hybrid.request(request("/participants", "live-token"), ok);
    await hybrid.request(request("/grants", "unknown-token"), ok);
    await hybrid.request(request("/dashboard"), ok);

    expect(live.calls).toHaveLength(0);
    expect(mock.calls.map((call) => call.token)).toEqual(["mock-token", undefined, undefined]);
  });

  it("ends the bridged session on logout, even when the backend call fails", async () => {
    const failing: ApiTransport = {
      request: () => Promise.reject(new Error("network")),
    };
    const sessions = bridge();
    const hybrid = new HybridApiTransport(failing, transport(), parseLiveRoutes("/auth"), sessions);

    await expect(hybrid.request(request("/auth/logout", "live-token"), ok)).rejects.toThrow();
    expect(sessions.forgotten).toEqual(["live-token"]);
  });
});

describe("parseLiveRoutes", () => {
  it("expands prefixes to whole-segment route matches", () => {
    const routes = parseLiveRoutes(" /auth/ , /admin/users ");
    expect(routes.has("/auth/login")).toBe(true);
    expect(routes.has("/auth/password-reset/confirm")).toBe(true);
    expect(routes.has("/admin/users")).toBe(true);
    expect(routes.has("/admin/users/:id")).toBe(true);
    expect(routes.has("/admin/roles")).toBe(false);
    expect(routes.has("/dashboard")).toBe(false);
  });

  it("matches one route exactly with a leading '='", () => {
    const routes = parseLiveRoutes("=/pillars,/pillars/:id");
    expect(routes.has("/pillars")).toBe(true);
    expect(routes.has("/pillars/:id")).toBe(true);
    expect(routes.has("/pillars/:id/restore")).toBe(true);
    // The pillar-scoped routes stay on the mock.
    expect(routes.has("/pillars/:pillar")).toBe(false);
    expect(routes.has("/pillars/:pillar/summary")).toBe(false);
    expect(() => parseLiveRoutes("=/pillar")).toThrow(/no API route matches =\/pillar/);
  });

  it("refuses prefixes that match no route, including partial segments", () => {
    expect(() => parseLiveRoutes("/admin/user")).toThrow(/no API route matches \/admin\/user/);
    expect(() => parseLiveRoutes(" , ")).toThrow(/names no routes/);
  });
});

describe("createPortalApiClient in hybrid mode", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("needs a base URL and the live routes", () => {
    vi.stubEnv("PORTAL_API_MODE", "hybrid");
    vi.stubEnv("PORTAL_API_BASE_URL", "");
    expect(() => createPortalApiClient()).toThrow(/Hybrid API mode requires an HTTP\(S\)/);
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test/api/v1");
    vi.stubEnv("PORTAL_API_LIVE_ROUTES", "");
    expect(() => createPortalApiClient()).toThrow(/requires PORTAL_API_LIVE_ROUTES/);
    vi.stubEnv("PORTAL_API_LIVE_ROUTES", "/auth");
    expect(() => createPortalApiClient()).not.toThrow();
  });

  it("rejects unknown modes", () => {
    vi.stubEnv("PORTAL_API_MODE", "staging");
    expect(() => createPortalApiClient()).toThrow(/expected mock, live or hybrid/);
  });
});

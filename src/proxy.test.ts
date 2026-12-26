import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
// Next.js needs AsyncLocalStorage while the proxy refreshes; src/test/setup.ts provides it.

// postAuth defaults to the real implementation (reaching fetch), so tests that stub
// PORTAL_API_MODE/fetch directly still exercise it end to end; others override it once.
const fakePostAuth = vi.hoisted(() => vi.fn());
vi.mock("./lib/auth/auth-request", async (original) => {
  const actual = await original<typeof import("./lib/auth/auth-request")>();
  fakePostAuth.mockImplementation(actual.postAuth);
  return { ...actual, postAuth: fakePostAuth };
});

import { NextRequest } from "next/server";
import { unstable_doesMiddlewareMatch } from "next/experimental/testing/server";
import { config, proxy } from "./proxy";

const tokenPair = (token: string, refreshToken: string) => ({
  token,
  expireAt: new Date(Date.now() + 3600_000).toISOString(),
  refreshToken,
  refreshExpireAt: new Date(Date.now() + 86_400_000).toISOString(),
});

/** A portal request carrying the given session cookies. */
function requestWith(cookies: Record<string, string>, path = "/dashboard") {
  const cookie = Object.entries(cookies)
    .map(([name, value]) => `${name}=${encodeURIComponent(value)}`)
    .join("; ");
  return new NextRequest(`http://localhost${path}`, { headers: cookie ? { cookie } : {} });
}

const meta = (expiresAt: number, remember = true) => JSON.stringify({ expiresAt, remember });

/** The cookies the proxy hands on to the page, as Next.js forwards them. */
function forwardedCookies(response: Response): string {
  return response.headers.get("x-middleware-request-cookie") ?? "";
}

describe("proxy", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lets a request with a live token through without refreshing", async () => {
    const response = await proxy(
      requestWith({
        psp_session: "still-good",
        psp_refresh: "r",
        psp_session_meta: meta(Date.now() + 10 * 60_000),
      })
    );

    expect(response.status).toBe(200);
    expect(response.cookies.get("psp_session")).toBeUndefined();
    expect(fakePostAuth).not.toHaveBeenCalled();
  });

  it("redirects a protected request without a cookie to login", async () => {
    const response = await proxy(new NextRequest("http://localhost/referrals"));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login?redirect=%2Freferrals");
  });

  it("keeps login public", async () => {
    const response = await proxy(new NextRequest("http://localhost/login"));

    expect(response.status).toBe(200);
  });

  it("refreshes a missing access token and hands the new one to the page", async () => {
    fakePostAuth.mockResolvedValueOnce({
      resultCode: 200,
      success: true,
      message: "OK",
      data: tokenPair("new-token", "new-refresh"),
    });
    const response = await proxy(requestWith({ psp_refresh: "old-refresh" }));

    expect(response.status).toBe(200);
    const token = response.cookies.get("psp_session")?.value;
    expect(token).toBe("new-token");
    expect(response.cookies.get("psp_refresh")?.value).toBe("new-refresh");
    expect(forwardedCookies(response)).toContain(`psp_session=${token}`);
  });

  it("refreshes a token that expires within a minute and keeps the remember choice", async () => {
    fakePostAuth.mockResolvedValueOnce({
      resultCode: 200,
      success: true,
      message: "OK",
      data: tokenPair("new-token", "new-refresh"),
    });
    const response = await proxy(
      requestWith({
        psp_session: "almost-stale",
        psp_refresh: "old-refresh",
        psp_session_meta: meta(Date.now() + 30_000, false),
      })
    );

    const refreshed = response.cookies.get("psp_session");
    expect(refreshed?.value).toBe("new-token");
    expect(refreshed?.maxAge).toBeUndefined();
    expect(JSON.parse(response.cookies.get("psp_session_meta")!.value).remember).toBe(false);
  });

  it("sends the user to login when the refresh token is rejected", async () => {
    fakePostAuth.mockResolvedValueOnce({
      resultCode: 401,
      success: false,
      message: "Invalid refresh token",
      data: null,
    });
    const response = await proxy(
      requestWith({ psp_session: "stale", psp_refresh: "revoked", psp_session_meta: meta(0) })
    );

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login?redirect=%2Fdashboard");
    for (const name of ["psp_session", "psp_refresh", "psp_session_meta"])
      expect(response.cookies.get(name)?.value).toBe("");
  });

  it.each([
    [429, "rate limited"],
    [408, "timed out"],
    [503, "down"],
  ])("never signs the user out when refresh is %s (%s)", async (status) => {
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            resultCode: status,
            success: false,
            message: "Try later",
            data: null,
          }),
          { status }
        )
      )
    );
    const response = await proxy(
      requestWith({
        psp_session: "still-good",
        psp_refresh: "r",
        psp_session_meta: meta(Date.now() + 30_000),
      })
    );

    expect(response.status).toBe(200);
    expect(response.cookies.getAll()).toEqual([]);
  });

  it("keeps the refresh token when it cannot refresh an expired session", async () => {
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const response = await proxy(requestWith({ psp_refresh: "still-valid" }));

    expect(response.status).toBe(307);
    expect(response.headers.get("location")).toBe("http://localhost/login?redirect=%2Fdashboard");
    expect(response.cookies.getAll()).toEqual([]);
  });

  it("keeps the current token when the auth service cannot be reached", async () => {
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const response = await proxy(
      requestWith({
        psp_session: "still-good",
        psp_refresh: "r",
        psp_session_meta: meta(Date.now() + 30_000),
      })
    );

    expect(response.status).toBe(200);
    expect(response.cookies.get("psp_session")).toBeUndefined();
  });

  it("exempts the public logo while protecting portal routes", () => {
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: "/onwards-logo.png" })).toBe(
      false
    );
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: "/dashboard" })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, nextConfig: {}, url: "/participants" })).toBe(
      true
    );
  });
});

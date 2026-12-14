import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// A working cookie jar, so the challenge set by one action is read by the next.
const jar = new Map<string, string>();
const cookieStore = {
  get: vi.fn((name: string) => (jar.has(name) ? { name, value: jar.get(name)! } : undefined)),
  set: vi.fn<(name: string, value: string, options?: object) => void>(
    (name, value) => void jar.set(name, value)
  ),
  delete: vi.fn((name: string) => void jar.delete(name)),
};
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));

import {
  changeInitialPasswordAction,
  loginAction,
  logoutAction,
  resendOtpAction,
  verifyOtpAction,
} from "./actions";
import {
  confirmPasswordResetAction,
  requestPasswordResetAction,
  verifyPasswordResetAction,
} from "./password-actions";
import { issueMockSession, resetMockStore } from "../mock-api/store";
import { createPortalApiClient } from "../api/portal-client";
import { createEnvelopeSchema } from "../api/contracts";
import { z } from "zod";

const OTP = "123456";

beforeEach(() => {
  resetMockStore();
  jar.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const liveEnvelope = (status: number, data: unknown, message = "OK") =>
  new Response(JSON.stringify({ resultCode: status, success: status < 400, message, data }), {
    status,
  });

function stubLiveResponse(status: number, body: unknown) {
  vi.stubEnv("PORTAL_API_MODE", "live");
  vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status })));
}

async function signIn(remember = true): Promise<string> {
  await loginAction("john.doe", "onwards-demo", remember);
  expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
  return jar.get("psp_session")!;
}

const me = (token: string) =>
  createPortalApiClient().request(
    { method: "GET", path: "/auth/me", routeTemplate: "/auth/me", token },
    createEnvelopeSchema(z.unknown())
  );

describe("password step", () => {
  it("holds the challenge in a protected cookie and creates no session", async () => {
    const result = await loginAction("john.doe", "onwards-demo", true);
    expect(result).toEqual({
      success: true,
      challenge: { maskedPhone: "07•• ••• 101", maskedEmail: "jo•••••@onwards.example" },
    });
    expect(cookieStore.set).toHaveBeenCalledExactlyOnceWith(
      "psp_login_challenge",
      expect.any(String),
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", maxAge: 600 })
    );
    expect(jar.has("psp_session")).toBe(false);
    const { id } = JSON.parse(jar.get("psp_login_challenge")!);
    expect(JSON.stringify(result)).not.toContain(id);
  });

  it("returns the API's failure and flags a locked account", async () => {
    expect(await loginAction("john.doe", "wrong", false)).toEqual({
      success: false,
      error: "Incorrect email or password. 4 attempts left before the account is locked.",
    });
    for (let attempt = 0; attempt < 3; attempt++) await loginAction("john.doe", "wrong", false);
    expect(await loginAction("john.doe", "wrong", false)).toMatchObject({
      success: false,
      locked: true,
    });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("rejects blank credentials without calling the API", async () => {
    expect(await loginAction("  ", "onwards-demo")).toMatchObject({ success: false });
    expect(await loginAction("john.doe", "")).toMatchObject({ success: false });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("shows the API's invalid-credential message in live mode", async () => {
    stubLiveResponse(403, {
      resultCode: 403,
      success: false,
      message: "Invalid credentials",
      data: null,
    });
    expect(await loginAction("john.doe", "wrong", false)).toEqual({
      success: false,
      error: "Invalid credentials",
    });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("refuses a live API that skips the verification step", async () => {
    stubLiveResponse(200, {
      resultCode: 200,
      success: true,
      message: "OK",
      data: { token: "session-without-second-step" },
    });
    expect(await loginAction("john.doe", "onwards-demo", true)).toEqual({
      success: false,
      error: "Sign in failed. Please try again.",
    });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("keeps the service-unreachable message for a network failure", async () => {
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    expect(await loginAction("john.doe", "onwards-demo", false)).toEqual({
      success: false,
      error: "Could not reach the authentication service. Please try again.",
    });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });
});

describe("verification step", () => {
  it("stores the token pair in protected cookies and returns no token", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    await loginAction("john.doe", "onwards-demo", true);
    const result = await verifyOtpAction(OTP);
    expect(result).toEqual({
      success: true,
      user: { firstName: "John", initials: "JD", role: "Admin" },
      passwordChangeRequired: false,
    });
    const protectedFor = (maxAge: number) =>
      expect.objectContaining({ httpOnly: true, sameSite: "lax", path: "/", maxAge });
    expect(cookieStore.set).toHaveBeenCalledWith(
      "psp_session",
      expect.stringMatching(/^[0-9a-f-]{36}$/i),
      protectedFor(30 * 60)
    );
    expect(cookieStore.set).toHaveBeenCalledWith(
      "psp_refresh",
      expect.stringMatching(/^[0-9a-f-]{36}$/i),
      protectedFor(7 * 24 * 60 * 60)
    );
    expect(JSON.parse(jar.get("psp_session_meta")!)).toEqual({
      expiresAt: Date.parse("2026-09-30T08:30:00Z"),
      remember: true,
    });
    expect(JSON.stringify(result)).not.toContain(jar.get("psp_session"));
    expect(JSON.stringify(result)).not.toContain(jar.get("psp_refresh"));
    expect(jar.has("psp_login_challenge")).toBe(false);
    expect((await me(jar.get("psp_session")!)).resultCode).toBe(200);
  });

  it("makes browser-session cookies when the user does not stay signed in", async () => {
    await signIn(false);
    for (const [name, , options] of cookieStore.set.mock.calls)
      if (name !== "psp_login_challenge") expect(options).not.toHaveProperty("maxAge");
  });

  it("reads a live token pair with the API's zone-less timestamps", async () => {
    await loginAction("john.doe", "onwards-demo", true);
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    const envelope = (data: unknown, message = "OK") =>
      new Response(JSON.stringify({ resultCode: 200, success: true, message, data }));
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(
          envelope(
            {
              token: "1DZ0bhqd6An9XTlUWj4FouNIxXn2eTQUPZ8ja49m-QQ",
              expireAt: "2026-09-26 17:37:27",
              refreshToken: "d38rpKxC6YUhfX7spl1eTzYZJCmc3QczezpQJwnJ7q8",
              refreshExpireAt: "2026-10-03 17:07:27",
            },
            "Login successful"
          )
        )
        .mockResolvedValueOnce(
          envelope({
            user: { id: 1, first_name: "Judy", last_name: "Mwangi", email: null },
            grants: [],
            roles: [],
          })
        )
    );
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
    expect(jar.get("psp_session")).toBe("1DZ0bhqd6An9XTlUWj4FouNIxXn2eTQUPZ8ja49m-QQ");
    expect(jar.get("psp_refresh")).toBe("d38rpKxC6YUhfX7spl1eTzYZJCmc3QczezpQJwnJ7q8");
    expect(JSON.parse(jar.get("psp_session_meta")!).expiresAt).toBe(
      Date.parse("2026-09-26T14:37:27Z")
    );
  });

  it("starts over when the token pair has no readable expiry", async () => {
    await loginAction("john.doe", "onwards-demo", true);
    stubLiveResponse(200, {
      resultCode: 200,
      success: true,
      message: "Login successful",
      data: { token: "t", expireAt: "soon", refreshToken: "r", refreshExpireAt: "later" },
    });
    expect(await verifyOtpAction(OTP)).toEqual({
      success: false,
      expired: true,
      error: "Sign in failed. Please sign in again.",
    });
    expect(jar.has("psp_session")).toBe(false);
    expect(jar.has("psp_login_challenge")).toBe(false);
  });

  it.each([
    [
      "refuses the new session",
      () => Promise.resolve(liveEnvelope(403, null, "Permission denied")),
    ],
    ["cannot be reached", () => Promise.reject(new Error("offline"))],
  ])("revokes the issued tokens and starts over when /auth/me %s", async (_, meResponse) => {
    await loginAction("john.doe", "onwards-demo", true);
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    const fetchSpy = vi
      .fn()
      .mockResolvedValueOnce(
        liveEnvelope(200, {
          token: "issued-access",
          expireAt: "2026-09-26 17:37:27",
          refreshToken: "issued-refresh",
          refreshExpireAt: "2026-10-03 17:07:27",
        })
      )
      .mockImplementationOnce(meResponse)
      .mockResolvedValueOnce(liveEnvelope(200, null));
    vi.stubGlobal("fetch", fetchSpy);

    expect(await verifyOtpAction(OTP)).toEqual({
      success: false,
      expired: true,
      error: "Sign in failed. Please sign in again.",
    });
    const [logoutUrl, logout] = fetchSpy.mock.calls[2];
    expect(String(logoutUrl)).toBe("https://example.test/auth/logout");
    expect(logout.headers.Authorization).toBe("Bearer issued-access");
    expect(JSON.parse(logout.body)).toEqual({
      refreshToken: "issued-refresh",
      allDevices: false,
    });
    expect(jar.has("psp_session")).toBe(false);
    expect(jar.has("psp_refresh")).toBe(false);
    expect(jar.has("psp_login_challenge")).toBe(false);
  });

  it("keeps the challenge after a wrong code and creates no session", async () => {
    await loginAction("john.doe", "onwards-demo", true);
    expect(await verifyOtpAction("000000")).toEqual({
      success: false,
      error: "That code isn’t right. Check the latest SMS and try again.",
    });
    expect(jar.has("psp_session")).toBe(false);
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
  });

  it("sends the user back to sign in once the challenge is gone", async () => {
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: false, expired: true });
    await loginAction("john.doe", "onwards-demo", true);
    for (let attempt = 0; attempt < 4; attempt++) await verifyOtpAction("000000");
    expect(await verifyOtpAction("000000")).toMatchObject({ success: false, expired: true });
    expect(jar.has("psp_login_challenge")).toBe(false);
    expect(jar.has("psp_session")).toBe(false);
  });

  it("rejects anything but six digits", async () => {
    await loginAction("john.doe", "onwards-demo", true);
    expect(await verifyOtpAction("12345")).toEqual({
      success: false,
      error: "Enter the 6-digit code.",
    });
    expect(await verifyOtpAction(123456 as unknown as string)).toMatchObject({ success: false });
  });

  it("resends a code only while a challenge is open", async () => {
    expect(await resendOtpAction()).toMatchObject({ success: false, expired: true });
    await loginAction("john.doe", "onwards-demo", true);
    expect(await resendOtpAction()).toEqual({ success: true });
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
  });
});

describe("logout", () => {
  it("revokes both tokens and removes every session cookie", async () => {
    const token = await signIn();
    const refreshToken = jar.get("psp_refresh")!;
    await logoutAction();
    for (const name of ["psp_session", "psp_refresh", "psp_session_meta"])
      expect(cookieStore.delete).toHaveBeenCalledWith(name);
    expect((await me(token)).resultCode).toBe(401);
    const refreshed = await createPortalApiClient().request(
      {
        method: "POST",
        path: "/auth/refresh",
        routeTemplate: "/auth/refresh",
        body: { refreshToken },
      },
      createEnvelopeSchema(z.unknown())
    );
    expect(refreshed.resultCode).toBe(401);
  });

  it("allows a fresh login after revoking a previous token", async () => {
    const oldToken = await signIn();
    await logoutAction();
    const newToken = await signIn();
    expect(newToken).not.toBe(oldToken);
    expect((await me(newToken)).resultCode).toBe(200);
  });

  it("supports signing out every device", async () => {
    const currentToken = await signIn();
    const otherSession = issueMockSession(1);
    await logoutAction(true);
    expect((await me(currentToken)).resultCode).toBe(401);
    const refreshed = await createPortalApiClient().request(
      {
        method: "POST",
        path: "/auth/refresh",
        routeTemplate: "/auth/refresh",
        body: { refreshToken: otherSession.refreshToken },
      },
      createEnvelopeSchema(z.unknown())
    );
    expect(refreshed.resultCode).toBe(401);
  });

  it("refreshes an expired access token before signing out every device", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    const currentToken = await signIn();
    const currentRefreshToken = jar.get("psp_refresh")!;
    const otherSession = issueMockSession(1);
    vi.setSystemTime(new Date("2026-09-30T08:31:00Z"));

    await logoutAction(true);

    expect((await me(currentToken)).resultCode).toBe(401);
    expect((await me(otherSession.token)).resultCode).toBe(401);
    for (const refreshToken of [currentRefreshToken, otherSession.refreshToken]) {
      const response = await createPortalApiClient().request(
        {
          method: "POST",
          path: "/auth/refresh",
          routeTemplate: "/auth/refresh",
          body: { refreshToken },
        },
        createEnvelopeSchema(z.unknown())
      );
      expect(response.resultCode).toBe(401);
    }
  });
});

describe("password reset", () => {
  it("requests and verifies a code, then replaces the password", async () => {
    const sent = await requestPasswordResetAction("john.doe@onwards.example");
    expect(sent).toMatchObject({
      success: true,
      maskedPhone: "•••• ••••",
      expiresAt: expect.any(String),
    });
    expect(await verifyPasswordResetAction("john.doe@onwards.example", OTP)).toEqual({
      success: true,
    });
    expect(
      await confirmPasswordResetAction("john.doe@onwards.example", OTP, "Str0ng!Passw0rd")
    ).toEqual({ success: true });
    expect(await loginAction("john.doe", "onwards-demo")).toMatchObject({ success: false });
    expect(await loginAction("john.doe", "Str0ng!Passw0rd")).toMatchObject({ success: true });
  });

  it("uses the common reset endpoint and does not expose reset secrets", async () => {
    vi.stubEnv("PORTAL_API_MODE", "live");
    vi.stubEnv("PORTAL_API_BASE_URL", "https://example.test");
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          resultCode: 200,
          success: true,
          message: "OK",
          data: { maskedPhone: "•••• ••••", expiresAt: "2026-09-30T08:30:00.000Z" },
        })
      )
    );
    vi.stubGlobal("fetch", fetchSpy);
    expect(await requestPasswordResetAction("john.doe@onwards.example")).toMatchObject({
      success: true,
      maskedPhone: "•••• ••••",
    });
    const [url, request] = fetchSpy.mock.calls[0];
    expect(String(url)).toBe("https://example.test/auth/password-reset/request");
    expect(JSON.parse(request.body)).toEqual({ email: "john.doe@onwards.example" });
  });

  it("rejects an invalid email and a weak password before calling the API", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await requestPasswordResetAction("john.doe")).toEqual({
      success: false,
      error: "Enter a valid email address.",
    });
    expect(await verifyPasswordResetAction("john.doe@onwards.example", "bad")).toEqual({
      success: false,
      error: "Enter the six-digit code sent to your registered phone.",
    });
    expect(await confirmPasswordResetAction("john.doe@onwards.example", OTP, "short")).toEqual({
      success: false,
      error: "Choose a password that meets every requirement.",
    });
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports an invalid or expired verification code", async () => {
    expect(await verifyPasswordResetAction("john.doe@onwards.example", OTP)).toEqual({
      success: false,
      error: "The reset code is not valid.",
    });
  });
});

describe("changeInitialPasswordAction", () => {
  it("checks identity's length rule and a changed password before calling it", async () => {
    cookieStore.get.mockReturnValue({ name: "psp_session", value: "token" });
    expect(await changeInitialPasswordAction("initial-password", "short")).toMatchObject({
      success: false,
      error: "Use a password of 12 to 128 characters.",
    });
    expect(
      await changeInitialPasswordAction("same-long-password", "same-long-password")
    ).toMatchObject({ success: false, error: expect.stringContaining("different") });
  });

  it("asks for a new sign-in when the session has gone", async () => {
    cookieStore.get.mockReturnValue(undefined);
    expect(await changeInitialPasswordAction("initial-password", "a-long-new-password")).toEqual({
      success: false,
      error: "Your session has ended. Sign in again.",
    });
  });
});

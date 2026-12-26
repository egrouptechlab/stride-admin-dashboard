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

// Every /auth/* call and the /auth/me lookup go through createPortalApiClient().request().
// Defaulting to the real implementation means a test that stubs PORTAL_API_MODE=live and a
// global fetch still exercises that wiring end to end; other tests queue a canned reply.
const fakeRequest = vi.hoisted(() => vi.fn());
vi.mock("../api/portal-client", async (original) => {
  const actual = await original<typeof import("../api/portal-client")>();
  fakeRequest.mockImplementation(
    (...args: Parameters<ReturnType<typeof actual.createPortalApiClient>["request"]>) =>
      actual.createPortalApiClient().request(...args)
  );
  return { ...actual, createPortalApiClient: () => ({ request: fakeRequest }) };
});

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

const OTP = "123456";

beforeEach(() => {
  jar.clear();
  vi.clearAllMocks();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const ok = (data: unknown, message = "OK") => ({ resultCode: 200, success: true, message, data });
const fail = (resultCode: number, message: string) => ({
  resultCode,
  success: false,
  message,
  data: null,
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

/** A login challenge reply, as /auth/login answers it. */
const challengeReply = () =>
  ok({
    challengeId: "ch_1",
    maskedPhone: "07•• ••• 101",
    maskedEmail: "jo•••••@onwards.example",
  });
/** A fresh token pair reply, as /auth/otp/verify answers it. */
const tokenPairReply = (token = "session-token", refreshToken = "refresh-token") =>
  ok({
    token,
    expireAt: "2026-09-30T08:30:00.000Z",
    refreshToken,
    refreshExpireAt: "2026-10-07T08:00:00.000Z",
  });
/** A /auth/me reply for the signed-in user John Doe, Admin. */
const johnDoeReply = () =>
  ok({
    user: { id: 1, first_name: "John", last_name: "Doe", email: "john.doe@onwards.example" },
    roles: ["Admin"],
  });

/** Queues a login challenge, then signs in with the token pair and /auth/me replies. */
async function signIn(remember = true, token = "session-token", refreshToken = "refresh-token") {
  fakeRequest.mockResolvedValueOnce(challengeReply());
  await loginAction("john.doe", "onwards-demo", remember);
  fakeRequest
    .mockResolvedValueOnce(tokenPairReply(token, refreshToken))
    .mockResolvedValueOnce(johnDoeReply());
  expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
}

describe("password step", () => {
  it("holds the challenge in a protected cookie and creates no session", async () => {
    fakeRequest.mockResolvedValueOnce(challengeReply());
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
    expect(id).toBe("ch_1");
    expect(JSON.stringify(result)).not.toContain(id);
  });

  it("returns the API's failure and flags a locked account", async () => {
    fakeRequest.mockResolvedValueOnce(
      fail(403, "Incorrect email or password. 4 attempts left before the account is locked.")
    );
    expect(await loginAction("john.doe", "wrong", false)).toEqual({
      success: false,
      error: "Incorrect email or password. 4 attempts left before the account is locked.",
    });
    fakeRequest.mockResolvedValueOnce(fail(423, "Too many attempts. The account is locked."));
    expect(await loginAction("john.doe", "wrong", false)).toMatchObject({
      success: false,
      locked: true,
    });
    expect(cookieStore.set).not.toHaveBeenCalled();
  });

  it("rejects blank credentials without calling the API", async () => {
    expect(await loginAction("  ", "onwards-demo")).toMatchObject({ success: false });
    expect(await loginAction("john.doe", "")).toMatchObject({ success: false });
    expect(fakeRequest).not.toHaveBeenCalled();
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
    fakeRequest.mockResolvedValueOnce(challengeReply());
    await loginAction("john.doe", "onwards-demo", true);
    fakeRequest
      .mockResolvedValueOnce(tokenPairReply("session-token", "refresh-token"))
      .mockResolvedValueOnce(johnDoeReply());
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
      "session-token",
      protectedFor(30 * 60)
    );
    expect(cookieStore.set).toHaveBeenCalledWith(
      "psp_refresh",
      "refresh-token",
      protectedFor(7 * 24 * 60 * 60)
    );
    expect(JSON.parse(jar.get("psp_session_meta")!)).toEqual({
      expiresAt: Date.parse("2026-09-30T08:30:00Z"),
      remember: true,
    });
    expect(JSON.stringify(result)).not.toContain(jar.get("psp_session"));
    expect(JSON.stringify(result)).not.toContain(jar.get("psp_refresh"));
    expect(jar.has("psp_login_challenge")).toBe(false);
  });

  it("makes browser-session cookies when the user does not stay signed in", async () => {
    await signIn(false);
    for (const [name, , options] of cookieStore.set.mock.calls)
      if (name !== "psp_login_challenge") expect(options).not.toHaveProperty("maxAge");
  });

  it("reads a live token pair with the API's zone-less timestamps", async () => {
    fakeRequest.mockResolvedValueOnce(challengeReply());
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
    fakeRequest.mockResolvedValueOnce(challengeReply());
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
    fakeRequest.mockResolvedValueOnce(challengeReply());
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
    fakeRequest.mockResolvedValueOnce(challengeReply());
    await loginAction("john.doe", "onwards-demo", true);
    fakeRequest.mockResolvedValueOnce(
      fail(400, "That code isn’t right. Check the latest SMS and try again.")
    );
    expect(await verifyOtpAction("000000")).toEqual({
      success: false,
      error: "That code isn’t right. Check the latest SMS and try again.",
    });
    expect(jar.has("psp_session")).toBe(false);
    fakeRequest.mockResolvedValueOnce(tokenPairReply()).mockResolvedValueOnce(johnDoeReply());
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
  });

  it("sends the user back to sign in once the challenge is gone", async () => {
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: false, expired: true });
    fakeRequest.mockResolvedValueOnce(challengeReply());
    await loginAction("john.doe", "onwards-demo", true);
    fakeRequest.mockResolvedValueOnce(
      fail(410, "Too many attempts. Sign in again to get a new code.")
    );
    expect(await verifyOtpAction("000000")).toMatchObject({ success: false, expired: true });
    expect(jar.has("psp_login_challenge")).toBe(false);
    expect(jar.has("psp_session")).toBe(false);
  });

  it("rejects anything but six digits", async () => {
    fakeRequest.mockResolvedValueOnce(challengeReply());
    await loginAction("john.doe", "onwards-demo", true);
    expect(await verifyOtpAction("12345")).toEqual({
      success: false,
      error: "Enter the 6-digit code.",
    });
    expect(await verifyOtpAction(123456 as unknown as string)).toMatchObject({ success: false });
  });

  it("resends a code only while a challenge is open", async () => {
    expect(await resendOtpAction()).toMatchObject({ success: false, expired: true });
    fakeRequest.mockResolvedValueOnce(challengeReply());
    await loginAction("john.doe", "onwards-demo", true);
    fakeRequest.mockResolvedValueOnce(ok(null));
    expect(await resendOtpAction()).toEqual({ success: true });
    fakeRequest.mockResolvedValueOnce(tokenPairReply()).mockResolvedValueOnce(johnDoeReply());
    expect(await verifyOtpAction(OTP)).toMatchObject({ success: true });
  });
});

describe("logout", () => {
  it("revokes both tokens and removes every session cookie", async () => {
    await signIn();
    const refreshToken = jar.get("psp_refresh")!;
    fakeRequest.mockResolvedValueOnce(ok(null));
    await logoutAction();
    expect(fakeRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/auth/logout",
        body: { refreshToken, allDevices: false },
        token: "session-token",
      }),
      expect.anything()
    );
    for (const name of ["psp_session", "psp_refresh", "psp_session_meta"])
      expect(cookieStore.delete).toHaveBeenCalledWith(name);
  });

  it("supports signing out every device", async () => {
    await signIn();
    const refreshToken = jar.get("psp_refresh")!;
    fakeRequest.mockResolvedValueOnce(ok(null));
    await logoutAction(true);
    expect(fakeRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: "/auth/logout",
        body: { refreshToken, allDevices: true },
        token: "session-token",
      }),
      expect.anything()
    );
  });

  it("refreshes an expired access token before signing out every device", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    await signIn();
    const oldRefreshToken = jar.get("psp_refresh")!;
    vi.setSystemTime(new Date("2026-09-30T08:31:00Z"));
    fakeRequest
      .mockResolvedValueOnce(ok(tokenPairReplyData("refreshed-token", "refreshed-refresh")))
      .mockResolvedValueOnce(ok(null));
    await logoutAction(true);
    expect(fakeRequest).toHaveBeenLastCalledWith(
      expect.objectContaining({
        path: "/auth/logout",
        body: { refreshToken: "refreshed-refresh", allDevices: true },
        token: "refreshed-token",
      }),
      expect.anything()
    );
    expect(fakeRequest).toHaveBeenCalledWith(
      expect.objectContaining({ path: "/auth/refresh", body: { refreshToken: oldRefreshToken } }),
      expect.anything()
    );
  });
});

function tokenPairReplyData(token: string, refreshToken: string) {
  return {
    token,
    expireAt: "2026-09-30T09:00:00.000Z",
    refreshToken,
    refreshExpireAt: "2026-10-07T08:00:00.000Z",
  };
}

describe("password reset", () => {
  it("requests and verifies a code, then replaces the password", async () => {
    fakeRequest.mockResolvedValueOnce(
      ok({ maskedPhone: "•••• ••••", expiresAt: "2026-09-30T08:30:00.000Z" })
    );
    const sent = await requestPasswordResetAction("john.doe@onwards.example");
    expect(sent).toMatchObject({
      success: true,
      maskedPhone: "•••• ••••",
      expiresAt: expect.any(String),
    });
    fakeRequest.mockResolvedValueOnce(ok(null));
    expect(await verifyPasswordResetAction("john.doe@onwards.example", OTP)).toEqual({
      success: true,
    });
    fakeRequest.mockResolvedValueOnce(ok(null));
    expect(
      await confirmPasswordResetAction("john.doe@onwards.example", OTP, "Str0ng!Passw0rd")
    ).toEqual({ success: true });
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
    expect(fakeRequest).not.toHaveBeenCalled();
  });

  it("reports an invalid or expired verification code", async () => {
    fakeRequest.mockResolvedValueOnce(fail(422, "The reset code is not valid."));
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
    expect(fakeRequest).not.toHaveBeenCalled();
  });

  it("asks for a new sign-in when the session has gone", async () => {
    cookieStore.get.mockReturnValue(undefined);
    expect(await changeInitialPasswordAction("initial-password", "a-long-new-password")).toEqual({
      success: false,
      error: "Your session has ended. Sign in again.",
    });
  });
});

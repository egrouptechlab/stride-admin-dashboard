import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import { handleMockRequest } from "./handlers";
import { DEMO_STAFF, MOCK_DEMO_USERNAME, MOCK_OTP_CODE } from "./seed";
import { ROLES } from "../auth/catalog";
import { issueMockSession, resetMockStore } from "./store";
import type { ApiRouteTemplate } from "../api/transport";

const call = (method: "GET" | "POST", path: ApiRouteTemplate, body?: unknown, token?: string) =>
  handleMockRequest({
    method,
    path,
    routeTemplate: path,
    correlationId: "auth-flow",
    token,
    body,
  });

const signIn = (username = "john.doe", password = "onwards-demo") =>
  call("POST", "/auth/login", { username, password });

async function challengeFor(username = "john.doe", password = "onwards-demo"): Promise<string> {
  const response = await signIn(username, password);
  expect(response.resultCode).toBe(200);
  return (response.data as { challengeId: string }).challengeId;
}

const verify = (challengeId: string, code: string) =>
  call("POST", "/auth/otp/verify", { challengeId, code });

beforeEach(() => resetMockStore());
afterEach(() => vi.useRealTimers());

describe("password step", () => {
  it("returns a challenge with masked contacts and no token", async () => {
    const response = await signIn();
    expect(response).toMatchObject({
      resultCode: 200,
      data: {
        challengeId: expect.stringMatching(/^[0-9a-f-]{36}$/i),
        maskedPhone: "07•• ••• 101",
        maskedEmail: "jo•••••@onwards.example",
      },
    });
    expect(JSON.stringify(response.data)).not.toContain("token");
    expect(JSON.stringify(response.data)).not.toContain("254712000101");
  });

  it("accepts the staff email in place of the username", async () => {
    expect((await signIn("John.Doe@onwards.example")).resultCode).toBe(200);
  });

  it("counts down failed attempts and locks the account for 15 minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    expect(await signIn("john.doe", "wrong")).toMatchObject({
      resultCode: 403,
      message: "Incorrect email or password. 4 attempts left before the account is locked.",
    });
    await signIn("john.doe", "wrong");
    await signIn("john.doe", "wrong");
    expect(await signIn("john.doe", "wrong")).toMatchObject({
      message: "Incorrect email or password. 1 attempt left before the account is locked.",
    });
    expect((await signIn("john.doe", "wrong")).resultCode).toBe(423);
    // The right password is refused while the lock holds.
    expect((await signIn()).resultCode).toBe(423);
    vi.setSystemTime(new Date("2026-09-30T08:15:01Z"));
    expect((await signIn()).resultCode).toBe(200);
  });

  it("answers an unknown account like a wrong password", async () => {
    expect(await signIn("nobody.here", "onwards-demo")).toMatchObject({
      resultCode: 403,
      message: "Incorrect email or password. 4 attempts left before the account is locked.",
    });
  });

  it("clears the failure count after a correct password", async () => {
    await signIn("john.doe", "wrong");
    await signIn();
    expect((await signIn("john.doe", "wrong")).message).toContain("4 attempts left");
  });
});

describe("demo super admin (mock only)", () => {
  it("prefills the Super admin, who holds every staff permission, so every feature can be seen", async () => {
    expect(MOCK_DEMO_USERNAME).toBe("super.admin");
    const pair = (await verify(await challengeFor(MOCK_DEMO_USERNAME), MOCK_OTP_CODE)).data as {
      token: string;
    };
    const me = (await call("GET", "/auth/me", undefined, pair.token)).data as {
      grants: { permissionCode: string }[];
      roles: string[];
    };
    const staffRoles = ROLES.filter((role) => role.audience === "STAFF");
    expect(me.roles).toEqual(["Super admin"]);
    const held = new Set(me.grants.map((grant) => grant.permissionCode));
    const missing = staffRoles
      .flatMap((role) => role.permissions)
      .filter((code) => !held.has(code));
    expect(missing).toEqual([]);
  });
});

describe("/auth/me for a merchant's own user", () => {
  const idOf = (username: string) =>
    DEMO_STAFF.findIndex((staff) => staff.username === username) + 1;

  it("includes the one organisation the merchant's roles resolve to", async () => {
    const { token } = issueMockSession(idOf("jane.wairimu"));
    const me = (await call("GET", "/auth/me", undefined, token)).data as {
      organisationId?: number;
    };
    expect(me.organisationId).toBe(1);
  });

  it("omits it for a staff user, who carries no organisation", async () => {
    const { token } = issueMockSession(idOf("john.doe"));
    const me = (await call("GET", "/auth/me", undefined, token)).data as {
      organisationId?: number;
    };
    expect(me.organisationId).toBeUndefined();
  });
});

describe("verification step", () => {
  it("accepts 123456 as the mock sign-in code", async () => {
    expect((await verify(await challengeFor(), "123456")).resultCode).toBe(200);
  });

  it("issues a token pair only for the right code, and only once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-26T14:07:27Z"));
    const challengeId = await challengeFor();
    const response = await verify(challengeId, MOCK_OTP_CODE);
    expect(response).toEqual({
      resultCode: 200,
      success: true,
      message: "Login successful",
      data: {
        token: expect.stringMatching(/^[0-9a-f-]{36}$/i),
        // 30 minutes and 7 days, on the API's East Africa clock.
        expireAt: "2026-09-26 17:37:27",
        refreshToken: expect.stringMatching(/^[0-9a-f-]{36}$/i),
        refreshExpireAt: "2026-10-03 17:07:27",
      },
    });
    const { token } = response.data as { token: string };
    expect(await call("GET", "/auth/me", undefined, token)).toMatchObject({
      resultCode: 200,
      data: {
        user: { first_name: "John", last_name: "Doe" },
        roles: ["Admin"],
      },
    });
    expect((await verify(challengeId, MOCK_OTP_CODE)).resultCode).toBe(410);
  });

  it("rejects a wrong code and drops the challenge after five of them", async () => {
    const challengeId = await challengeFor();
    for (let attempt = 0; attempt < 4; attempt++)
      expect((await verify(challengeId, "000000")).resultCode).toBe(403);
    expect((await verify(challengeId, "000000")).resultCode).toBe(410);
    expect((await verify(challengeId, MOCK_OTP_CODE)).resultCode).toBe(410);
  });

  it("expires a challenge after 10 minutes unless the code is resent", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    const expired = await challengeFor();
    const resent = await challengeFor();
    vi.setSystemTime(new Date("2026-09-30T08:09:00Z"));
    expect((await call("POST", "/auth/otp/resend", { challengeId: resent })).resultCode).toBe(200);
    vi.setSystemTime(new Date("2026-09-30T08:10:01Z"));
    expect((await verify(expired, MOCK_OTP_CODE)).resultCode).toBe(410);
    expect((await call("POST", "/auth/otp/resend", { challengeId: expired })).resultCode).toBe(410);
    expect((await verify(resent, MOCK_OTP_CODE)).resultCode).toBe(200);
  });

  it("rejects malformed verification requests", async () => {
    expect((await call("POST", "/auth/otp/verify", { code: MOCK_OTP_CODE })).resultCode).toBe(422);
    expect((await call("GET", "/auth/otp/verify")).resultCode).toBe(422);
    expect((await verify(crypto.randomUUID(), MOCK_OTP_CODE)).resultCode).toBe(410);
  });
});

describe("password reset", () => {
  const requestCode = (email: string) => call("POST", "/auth/password-reset/request", { email });
  const verifyCode = (email: string, code = MOCK_OTP_CODE) =>
    call("POST", "/auth/password-reset/verify", { email, code });
  const confirm = (email: string, code: string, newPassword: string) =>
    call("POST", "/auth/password-reset/confirm", { email, code, newPassword });
  const verifiedCode = async (email = "john.doe@onwards.example") => {
    await requestCode(email);
    await verifyCode(email);
    return MOCK_OTP_CODE;
  };

  it("answers known and unknown emails with the same generic response", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    const known = await requestCode("john.doe@onwards.example");
    const unknown = await requestCode("nobody@onwards.example");
    expect(known.resultCode).toBe(200);
    expect(unknown.resultCode).toBe(200);
    expect(unknown.data).toEqual(known.data);
    expect((unknown.data as { maskedPhone: string }).maskedPhone).toBe("•••• ••••");
    expect((await verifyCode("nobody@onwards.example")).resultCode).toBe(401);
  });

  it("requires verification, resets once and ends existing sessions", async () => {
    const session = (await verify(await challengeFor(), MOCK_OTP_CODE)).data as {
      token: string;
      refreshToken: string;
    };
    const email = "john.doe@onwards.example";
    await requestCode(email);
    expect((await confirm(email, MOCK_OTP_CODE, "Str0ng!Passw0rd")).resultCode).toBe(401);
    expect((await verifyCode(email)).resultCode).toBe(200);
    expect((await confirm(email, MOCK_OTP_CODE, "Str0ng!Passw0rd")).resultCode).toBe(200);
    expect((await call("GET", "/auth/me", undefined, session.token)).resultCode).toBe(401);
    expect(
      (await call("POST", "/auth/refresh", { refreshToken: session.refreshToken })).resultCode
    ).toBe(401);
    expect((await signIn("john.doe", "onwards-demo")).resultCode).toBe(403);
    expect((await signIn("john.doe", "Str0ng!Passw0rd")).resultCode).toBe(200);
    expect((await confirm(email, MOCK_OTP_CODE, "An0ther!Passw0rd")).resultCode).toBe(401);
  });

  it("unlocks a locked account", async () => {
    for (let attempt = 0; attempt < 5; attempt++) await signIn("john.doe", "wrong");
    expect((await signIn()).resultCode).toBe(423);
    const email = "john.doe@onwards.example";
    const code = await verifiedCode(email);
    await confirm(email, code, "Str0ng!Passw0rd");
    expect((await signIn("john.doe", "Str0ng!Passw0rd")).resultCode).toBe(200);
  });

  it("refuses a weak password but keeps the verified code usable", async () => {
    const email = "john.doe@onwards.example";
    const code = await verifiedCode(email);
    expect((await confirm(email, code, "short")).resultCode).toBe(422);
    expect((await confirm(email, code, "Str0ng!Passw0rd")).resultCode).toBe(200);
  });

  it("rejects previously used passwords", async () => {
    const email = "john.doe@onwards.example";
    const firstCode = await verifiedCode(email);
    expect((await confirm(email, firstCode, "Str0ng!Passw0rd")).resultCode).toBe(200);
    const secondCode = await verifiedCode(email);
    expect((await confirm(email, secondCode, "Str0ng!Passw0rd")).resultCode).toBe(422);
  });

  it("expires a reset code after 30 minutes", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-09-30T08:00:00Z"));
    const email = "john.doe@onwards.example";
    await requestCode(email);
    vi.setSystemTime(new Date("2026-09-30T08:30:01Z"));
    expect((await verifyCode(email)).resultCode).toBe(401);
  });
});

describe("PSP sign-in rules (spec X-01)", () => {
  const wrongPassword = (username: string) =>
    signIn(username, "onwards-demo").then((response) => ({
      resultCode: response.resultCode,
      message: response.message,
    }));

  it("lets only active staff in; others answer exactly like a wrong password", async () => {
    const stranger = await wrongPassword("nobody.here");
    expect(stranger.resultCode).toBe(403);
    // Suspended, still invited, and a merchant's user: indistinguishable from a stranger.
    for (const username of ["tom.ochieng", "alex.kimani", "jane.wairimu"])
      expect(await wrongPassword(username)).toEqual(stranger);
  });

  it("refuses a blocked back office channel, but only after the right password", async () => {
    expect((await signIn("rose.nyambura", "wrong")).resultCode).toBe(403);
    expect((await signIn("rose.nyambura", "wrong")).errorCode).toBeUndefined();
    expect(await signIn("rose.nyambura")).toMatchObject({
      resultCode: 403,
      errorCode: "CHANNEL_BLOCKED",
      data: null,
    });
  });

  it("records LOGIN_SUCCESS and LOGIN_FAILED for a known account", async () => {
    resetMockStore();
    const { getMockStore } = await import("./store");
    await signIn("brian.otieno", "wrong");
    await verify(await challengeFor("brian.otieno"), MOCK_OTP_CODE);
    const actions = getMockStore()
      .audit_log.filter((row) => row.entity_type === "user_account" && row.entity_id === 3)
      .map((row) => row.action);
    expect(actions).toEqual(["LOGIN_FAILED", "LOGIN_SUCCESS"]);
  });

  it("returns the profile with a masked phone and the forced-change flag", async () => {
    const pair = (await verify(await challengeFor(), MOCK_OTP_CODE)).data as { token: string };
    const me = await call("GET", "/auth/me", undefined, pair.token);
    expect(me.data).toMatchObject({
      user: {
        username: "john.doe",
        email: "john.doe@onwards.example",
        phone_number: "••••••0101",
        password_change_required: false,
      },
      roles: ["Admin"],
    });
    expect(JSON.stringify(me.data)).not.toMatch(/254712000101|password_hash|onwards-demo/);
  });

  it("lets an invited staff member set a first password, which activates the account", async () => {
    const email = "alex.kimani@onwards.example";
    await call("POST", "/auth/password-reset/request", { email });
    const verified = await call("POST", "/auth/password-reset/verify", {
      email,
      code: MOCK_OTP_CODE,
    });
    expect(verified.resultCode).toBe(200);
    const confirmed = await call("POST", "/auth/password-reset/confirm", {
      email,
      code: MOCK_OTP_CODE,
      newPassword: "Str0ng!Passw0rd",
    });
    expect(confirmed.resultCode).toBe(200);
    expect((await signIn("alex.kimani", "Str0ng!Passw0rd")).resultCode).toBe(200);
  });
});

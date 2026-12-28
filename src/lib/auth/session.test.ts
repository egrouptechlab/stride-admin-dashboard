import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));
const fakeRequest = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api/portal-client", () => ({
  createPortalApiClient: () => ({ request: fakeRequest }),
}));

import { dashboardReply } from "@/lib/api/identity-transport";
import { getSession, requireSession } from "./session-server";

const johnDoe = {
  user: {
    id: 1,
    first_name: "John",
    last_name: "Doe",
    email: "john.doe@onwards.example",
    username: "john.doe",
    password_change_required: false,
  },
  grants: [{ permissionCode: "backoffice.staff.manage" }],
  roles: ["Admin"],
};

beforeEach(() => {
  cookieStore.get.mockReset();
  fakeRequest.mockReset();
});

describe("session resolution", () => {
  it("returns null without a cookie", async () => {
    cookieStore.get.mockReturnValue(undefined);
    expect(await getSession()).toBeNull();
    expect(fakeRequest).not.toHaveBeenCalled();
  });

  it("resolves the signed-in user and grants through /auth/me", async () => {
    cookieStore.get.mockReturnValue({ value: "good-token" });
    fakeRequest.mockResolvedValue({ resultCode: 200, success: true, message: "OK", data: johnDoe });
    const session = await getSession();
    expect(session?.user).toMatchObject({ name: "John Doe" });
    expect(session?.user.email).toContain("@onwards.example");
    expect(session?.grants.length).toBeGreaterThan(0);
    expect(session?.user.roles).toEqual(["Admin"]);
    expect(JSON.stringify(session)).not.toContain("password_hash");
  });

  it("resolves a merchant's organisationId sent camelCase by identity, through the real conversion", async () => {
    cookieStore.get.mockReturnValue({ value: "good-token" });
    // identity sends `organisationId` camelCase on /auth/me; run it through the real
    // dashboardReply conversion (not a hand-built snake_case fixture) to prove it survives
    // as `organisation_id` and ends up on the session's user.organisationId.
    fakeRequest.mockResolvedValue(
      dashboardReply({
        resultCode: 200,
        success: true,
        message: "OK",
        data: { ...johnDoe, organisationId: 42 },
      })
    );
    const session = await getSession();
    expect(session?.user.organisationId).toBe(42);
  });

  it("redirects when the token is invalid", async () => {
    cookieStore.get.mockReturnValue({ value: "invalid-token" });
    fakeRequest.mockResolvedValue({
      resultCode: 401,
      success: false,
      message: "Invalid or expired token",
      data: null,
    });
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });
});

describe("forced password change (spec X-01)", () => {
  it("sends a flagged user to set a new password before any page or action", async () => {
    cookieStore.get.mockReturnValue({ value: "good-token" });
    fakeRequest.mockResolvedValue({
      resultCode: 200,
      success: true,
      message: "OK",
      data: { ...johnDoe, user: { ...johnDoe.user, password_change_required: true } },
    });
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login?change=required");
  });

  it("lets everyone else through", async () => {
    cookieStore.get.mockReturnValue({ value: "good-token" });
    fakeRequest.mockResolvedValue({ resultCode: 200, success: true, message: "OK", data: johnDoe });
    await expect(requireSession()).resolves.toMatchObject({ user: { username: "john.doe" } });
  });
});

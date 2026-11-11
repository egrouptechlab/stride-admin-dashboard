import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
vi.mock("next/navigation", () => ({
  redirect: vi.fn((path: string) => {
    throw new Error(`REDIRECT:${path}`);
  }),
}));

import { getSession, requireSession } from "./session-server";
import { issueMockToken, resetMockStore } from "../mock-api/store";

beforeEach(() => {
  resetMockStore();
  cookieStore.get.mockReset();
});

describe("session resolution", () => {
  it("returns null without a cookie", async () => {
    cookieStore.get.mockReturnValue(undefined);
    expect(await getSession()).toBeNull();
  });

  it("resolves the signed-in user and grants through /auth/me", async () => {
    cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
    const session = await getSession();
    expect(session?.user).toMatchObject({ name: "Wanjiku Kamau" });
    expect(session?.user.email).toContain("@onwards.example");
    expect(session?.grants.length).toBeGreaterThan(0);
    expect(session?.user.roles).toEqual(["Auditor", "PSP administrator"]);
    expect(JSON.stringify(session)).not.toContain("password_hash");
  });

  it("redirects when the token is invalid", async () => {
    cookieStore.get.mockReturnValue({ value: "invalid-token" });
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login");
  });
});

describe("forced password change (spec X-01)", () => {
  it("sends a flagged user to set a new password before any page or action", async () => {
    const { getMockStore } = await import("../mock-api/store");
    getMockStore().user_account[0].password_change_required = true;
    cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
    await expect(requireSession()).rejects.toThrow("REDIRECT:/login?change=required");
  });

  it("lets everyone else through", async () => {
    cookieStore.get.mockReturnValue({ value: issueMockToken(1) });
    await expect(requireSession()).resolves.toMatchObject({ user: { username: "wanjiku.kamau" } });
  });
});

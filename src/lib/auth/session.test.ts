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

import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { parseTokenPair } from "./tokens";

describe("identity token pair", () => {
  it("reads camelCase identity token fields after the transport maps them", () => {
    const pair = parseTokenPair({
      access_token: "access",
      access_expire_at: "2026-12-12T10:00:00Z",
      refresh_token: "refresh",
      refresh_expire_at: "2026-12-12T11:00:00Z",
      password_change_required: true,
    });
    expect(pair).toEqual({
      token: "access",
      expiresAt: Date.parse("2026-12-12T10:00:00Z"),
      refreshToken: "refresh",
      refreshExpiresAt: Date.parse("2026-12-12T11:00:00Z"),
    });
  });
});

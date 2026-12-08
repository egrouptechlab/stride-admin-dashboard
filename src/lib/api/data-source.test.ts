import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { servedByMock } = await import("./data-source");

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

describe("servedByMock", () => {
  it("is the mock in mock mode, and by default", () => {
    expect(servedByMock("/payouts/dashboard", env({}))).toBe(true);
    expect(servedByMock("/payouts/dashboard", env({ PORTAL_API_MODE: "mock" }))).toBe(true);
  });

  it("is never the mock in live mode", () => {
    expect(servedByMock("/payouts/dashboard", env({ PORTAL_API_MODE: "live" }))).toBe(false);
  });

  it("follows the live routes in hybrid mode", () => {
    const hybrid = env({ PORTAL_API_MODE: "hybrid", PORTAL_API_LIVE_ROUTES: "/payouts/dashboard" });
    expect(servedByMock("/payouts/dashboard", hybrid)).toBe(false);
    expect(servedByMock("/collections/pushes", hybrid)).toBe(true);
  });
});

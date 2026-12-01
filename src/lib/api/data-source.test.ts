import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { servedByMock } = await import("./data-source");

const env = (values: Record<string, string>) => values as unknown as NodeJS.ProcessEnv;

describe("servedByMock", () => {
  it("is the mock in mock mode, and by default", () => {
    expect(servedByMock("/payouts/batches", env({}))).toBe(true);
    expect(servedByMock("/payouts/batches", env({ PORTAL_API_MODE: "mock" }))).toBe(true);
  });

  it("is never the mock in live mode", () => {
    expect(servedByMock("/payouts/batches", env({ PORTAL_API_MODE: "live" }))).toBe(false);
  });

  it("follows the live routes in hybrid mode", () => {
    const hybrid = env({ PORTAL_API_MODE: "hybrid", PORTAL_API_LIVE_ROUTES: "/payouts/batches" });
    expect(servedByMock("/payouts/batches", hybrid)).toBe(false);
    expect(servedByMock("/payouts/approvals", hybrid)).toBe(true);
  });
});

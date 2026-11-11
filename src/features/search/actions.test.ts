import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const cookieStore = { get: vi.fn() };
vi.mock("next/headers", () => ({ cookies: vi.fn(async () => cookieStore) }));
const transport = vi.hoisted(() => ({
  calls: [] as { path: string; method: string; query?: unknown; body?: unknown }[],
}));
vi.mock("@/lib/api/portal-client", async () => {
  const { createApiClient } = await import("@/lib/api/client");
  const { MockApiTransport } = await import("@/lib/api/mock-transport");
  const { handleMockRequest } = await import("@/lib/mock-api/handlers");
  const inner = new MockApiTransport(handleMockRequest);
  return {
    createPortalApiClient: () =>
      createApiClient({
        request: (request, schema) => {
          transport.calls.push(request);
          return inner.request(request, schema);
        },
      }),
  };
});
import { issueMockToken, resetMockStore } from "@/lib/mock-api/store";
import { searchAction } from "./actions";

// samuel.kariuki, the auditor: every view code.
const AUDITOR = 13;
const searchCalls = () => transport.calls.filter((call) => call.path === "/search");

beforeEach(() => {
  resetMockStore();
  transport.calls = [];
  cookieStore.get.mockReturnValue({ value: issueMockToken(AUDITOR) });
});

describe("searchAction (spec X-03)", () => {
  it("refuses an invalid reference without asking the BFF", async () => {
    const result = await searchAction("482913858");
    expect(result).toMatchObject({ success: true, data: { invalidReference: true, results: [] } });
    expect(searchCalls()).toEqual([]);
  });

  it("sends nothing for input with nothing to search", async () => {
    expect(await searchAction("a")).toMatchObject({ success: true, data: { results: [] } });
    expect(searchCalls()).toEqual([]);
  });

  it("sends a phone number in the POST body, never in the URL", async () => {
    const result = await searchAction("0722 334 455");
    expect(result.success).toBe(true);
    const [call] = searchCalls();
    expect(call).toMatchObject({
      method: "POST",
      path: "/search",
      body: { query: "0722 334 455" },
    });
    expect(call.query).toBeUndefined();
  });

  it("returns what was searched and the results, with numbers still masked", async () => {
    const result = await searchAction("0722 334 455");
    expect(result.data?.detected).toContain("PHONE");
    expect(result.data?.results.length).toBeGreaterThan(0);
    expect(JSON.stringify(result)).not.toMatch(/254722334455|0722334455/);
  });

  it("refuses input that isn't text, or is too long", async () => {
    expect((await searchAction(7)).success).toBe(false);
    expect((await searchAction("x".repeat(101))).success).toBe(false);
  });
});

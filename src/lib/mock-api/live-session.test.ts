import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

import type { z } from "zod";
import type { ApiRequest, ApiTransport } from "../api/transport";
import { createMockSessionBridge } from "./live-session";
import { getMockStore, resetMockStore, resolveMockToken, revokeMockToken } from "./store";

/** A stand-in backend whose `/auth/me` knows one token per username. */
function liveBackend(users: Record<string, string>) {
  const request = vi.fn(async <T>(call: ApiRequest<unknown>, schema: z.ZodType<T>) => {
    const username = call.token ? users[call.token] : undefined;
    return schema.parse(
      username ? { success: true, data: { user: { username } } } : { success: false, data: null }
    );
  });
  return { request } as ApiTransport & { request: typeof request };
}

const mockUserId = (username: string) =>
  getMockStore().user_account.find((row) => row.username === username)!.id;

beforeEach(() => {
  resetMockStore();
});

describe("createMockSessionBridge", () => {
  it("gives a live session a mock token for the same username", async () => {
    const bridge = createMockSessionBridge(liveBackend({ "live-a": "Wanjiku.Kamau" }));

    const token = await bridge.mockToken("live-a", "c1");

    expect(token).toBeDefined();
    expect(resolveMockToken(token)).toBe(mockUserId("wanjiku.kamau"));
  });

  it("asks the backend once per live token and reuses the mock token", async () => {
    const live = liveBackend({ "live-b": "brian.otieno" });
    const bridge = createMockSessionBridge(live);

    const [first, second] = await Promise.all([
      bridge.mockToken("live-b", "c1"),
      bridge.mockToken("live-b", "c2"),
    ]);
    const third = await bridge.mockToken("live-b", "c3");

    expect(live.request).toHaveBeenCalledOnce();
    expect(second).toBe(first);
    expect(third).toBe(first);
  });

  it("reissues a mock token that has lapsed", async () => {
    const live = liveBackend({ "live-c": "mercy.wambui" });
    const bridge = createMockSessionBridge(live);
    const first = (await bridge.mockToken("live-c", "c1"))!;

    revokeMockToken(first);
    const second = await bridge.mockToken("live-c", "c2");

    expect(second).not.toBe(first);
    expect(resolveMockToken(second)).toBe(mockUserId("mercy.wambui"));
    expect(live.request).toHaveBeenCalledTimes(2);
  });

  it("bridges nothing for rejected tokens, unknown users or an unreachable backend", async () => {
    const bridge = createMockSessionBridge(liveBackend({ "live-d": "someone.else" }));
    expect(await bridge.mockToken("live-d", "c1")).toBeUndefined();
    expect(await bridge.mockToken("revoked", "c2")).toBeUndefined();

    const down = createMockSessionBridge({ request: () => Promise.reject(new Error("down")) });
    expect(await down.mockToken("live-e", "c3")).toBeUndefined();
  });

  it("ends the mock session when the live one is forgotten", async () => {
    const bridge = createMockSessionBridge(liveBackend({ "live-f": "wanjiku.kamau" }));
    const token = await bridge.mockToken("live-f", "c1");

    bridge.forget("live-f");
    await Promise.resolve();

    expect(resolveMockToken(token)).toBeUndefined();
  });
});

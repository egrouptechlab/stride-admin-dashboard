import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));
import { z } from "zod";
import { DirectServiceTransport } from "./collection-service-transport";
import { financeServiceSettings } from "./finance-service";

/*
 * Wallet routes are authenticated by Identity's signed grants, never the ops token or the dashboard
 * key: the transport exchanges the user's session token at Identity and forwards what it signs.
 */

const env = {
  FINANCE_SERVICE_BASE_URL: "https://finance.test/api/v1",
  FINANCE_SERVICE_DASHBOARD_API_KEY: "finance-key",
  FINANCE_SERVICE_OPS_TOKEN: "ops-token",
  IDENTITY_API_BASE_URL: "https://identity.test/api/v1/",
};
const transport = (extra: Record<string, string> = {}) =>
  new DirectServiceTransport(financeServiceSettings({ ...env, ...extra } as never));

const signedReply = () =>
  new Response(null, {
    status: 200,
    headers: {
      "X-User-Id": "17",
      "X-User-Roles": "FINANCE_TEAM",
      "X-User-Grants-Signed": "jwt.part.sig",
    },
  });
const financeReply = () => new Response('{"payload":{"ok":true}}', { status: 200 });

/** Identity answers `validate`; everything else is Finance. */
function fakeFetch(identity: () => Response = signedReply) {
  return vi.fn(async (url: URL) =>
    String(url).includes("/identity/auth/validate") ? identity() : financeReply()
  );
}
const calls = (fetchMock: ReturnType<typeof fakeFetch>) =>
  fetchMock.mock.calls as unknown as [URL, RequestInit][];
const finance = (fetchMock: ReturnType<typeof fakeFetch>) =>
  calls(fetchMock).filter(([url]) => String(url).startsWith("https://finance.test"));
const identity = (fetchMock: ReturnType<typeof fakeFetch>) =>
  calls(fetchMock).filter(([url]) => String(url).startsWith("https://identity.test"));

const wallets = (token: string | undefined, method: "GET" | "POST" = "GET") => ({
  method,
  path: "/wallets/abc/balance",
  routeTemplate: "/wallets/:walletId/balance" as const,
  ...(method === "POST" ? { body: {} } : {}),
  token,
  correlationId: "c",
});

afterEach(() => vi.unstubAllGlobals());

describe("finance wallet routes", () => {
  it("exchange the session at Identity and send only its signed grants", async () => {
    const fetchMock = fakeFetch();
    vi.stubGlobal("fetch", fetchMock);
    await transport().request(wallets("session-a"), z.unknown());

    const [validate] = identity(fetchMock);
    expect(String(validate[0])).toBe(
      "https://identity.test/api/v1/identity/auth/validate?audience=psp.finance"
    );
    expect(validate[1].method).toBe("POST");
    expect((validate[1].headers as Record<string, string>).Authorization).toBe("Bearer session-a");

    const [[url, init]] = finance(fetchMock);
    expect(String(url)).toBe("https://finance.test/api/v1/wallets/abc/balance");
    expect(init.headers).toMatchObject({
      "X-User-Id": "17",
      "X-User-Roles": "FINANCE_TEAM",
      "X-User-Grants-Signed": "jwt.part.sig",
    });
    const sent = init.headers as Record<string, string>;
    expect(sent["X-Finance-Ops-Token"]).toBeUndefined();
    expect(sent["X-Dashboard-Api-Key"]).toBeUndefined();
    expect(sent["X-User-Grants"]).toBeUndefined();
  });

  it("take writes, always with a freshly signed token; reads may reuse one", async () => {
    const fetchMock = fakeFetch();
    vi.stubGlobal("fetch", fetchMock);
    const wallet = transport();
    await wallet.request(wallets("session-b"), z.unknown());
    await wallet.request(wallets("session-b"), z.unknown());
    expect(identity(fetchMock)).toHaveLength(1);
    await wallet.request(wallets("session-b", "POST"), z.unknown());
    await wallet.request(wallets("session-b", "POST"), z.unknown());
    expect(identity(fetchMock)).toHaveLength(3);
    expect(finance(fetchMock)).toHaveLength(4);
  });

  it("stop at an Identity refusal: Finance is never called and the user is told to sign in", async () => {
    const fetchMock = fakeFetch(() => new Response(null, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(transport().request(wallets("session-c"), z.unknown())).rejects.toMatchObject({
      kind: "http",
      status: 401,
      message: "Your sign-in was refused. Sign in again.",
    });
    expect(finance(fetchMock)).toHaveLength(0);
  });

  it("treat Identity failing to sign as no connection, not as Finance's answer", async () => {
    const fetchMock = fakeFetch(() => new Response(null, { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(transport().request(wallets("session-d"), z.unknown())).rejects.toMatchObject({
      kind: "network",
      status: 503,
    });
    expect(finance(fetchMock)).toHaveLength(0);
  });

  it("need a signed-in user and an Identity address before anything is sent", async () => {
    const fetchMock = fakeFetch();
    vi.stubGlobal("fetch", fetchMock);
    await expect(transport().request(wallets(undefined), z.unknown())).rejects.toThrow(
      "A signed-in user is required for finance-service wallets"
    );
    await expect(
      transport({ IDENTITY_API_BASE_URL: "" }).request(wallets("session-e"), z.unknown())
    ).rejects.toThrow("IDENTITY_API_BASE_URL is not set");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("leave every other Finance route as it was", async () => {
    const fetchMock = fakeFetch();
    vi.stubGlobal("fetch", fetchMock);
    await transport().request(
      {
        method: "GET",
        path: "/reports/health",
        routeTemplate: "/reports/health",
        token: "session-f",
        correlationId: "c",
      },
      z.unknown()
    );
    expect(identity(fetchMock)).toHaveLength(0);
    expect(
      (finance(fetchMock)[0][1].headers as Record<string, string>)["X-Dashboard-Api-Key"]
    ).toBe("finance-key");
  });
});

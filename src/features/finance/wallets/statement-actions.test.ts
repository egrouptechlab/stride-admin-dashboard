import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => ({ value: "session-token" }) }),
}));

const can = vi.hoisted(() => ({ codes: new Set<string>() }));
vi.mock("@/lib/auth/session-server", () => ({
  sessionCan: vi.fn(async (...codes: string[]) => codes.some((code) => can.codes.has(code))),
  requireSession: vi.fn(async () => ({ user: { id: 7 }, grants: [] })),
}));
vi.mock("@/lib/auth/permissions", () => ({
  hasPermission: (_grants: unknown, code: string) => can.codes.has(code),
  hasAnyPermission: (_grants: unknown, codes: readonly string[]) =>
    codes.some((code) => can.codes.has(code)),
}));

import { exportWalletStatementAction, loadWalletStatementAction } from "./statement-actions";

/*
 * Runs through the real finance-service client and transport against a fake fetch: Identity signs
 * the grants, Finance answers with a statement. Asserted by what is sent and what the screen gets.
 */

const walletId = "11111111-1111-4111-8111-111111111111";
const period = { fromDay: "2026-12-01", toDay: "2026-12-07" };

const line = (id: number, type: string, extra = "") =>
  `{"movementId":${id},"movementType":"${type}","effectiveAt":"2026-12-02T08:00:00Z","amount":"1500.00",` +
  `"availableAfter":"48500.00","reservedAfter":"0.00","allocationId":null,"paymentId":null,"reference":"ref-${id}",` +
  `"payoutId":null,"actorId":${type === "CAPTURE" ? "null" : "9"}${extra}}`;
const statementBody = (lines: string[], total = lines.length) =>
  `{"payload":{"walletId":"${walletId}","currency":"KES","from":"2026-11-30T21:00:00Z","to":"2026-12-07T21:00:00Z",` +
  `"openingAvailable":"50000.00","openingReserved":"0.00","closingAvailable":"48500.00","closingReserved":"0.00",` +
  `"lines":{"records":[${lines.join(",")}],"pageNumber":0,"pageSize":10,"totalRecords":${total},"totalPages":1}}}`;

let financeReply: () => Response;
let fetchMock: ReturnType<typeof vi.fn>;
const json = (status: number, body: string) =>
  new Response(body, { status, headers: { "Content-Type": "application/json" } });
const financeCalls = () =>
  (fetchMock.mock.calls as unknown as [URL, RequestInit][])
    .filter(([url]) => String(url).startsWith("https://finance.test"))
    .map(([url, init]) => ({
      url: new URL(String(url)),
      headers: init.headers as Record<string, string>,
    }));

beforeEach(() => {
  can.codes = new Set();
  vi.stubEnv("FINANCE_SERVICE_BASE_URL", "https://finance.test");
  vi.stubEnv("IDENTITY_API_BASE_URL", "https://identity.test/api/v1");
  financeReply = () => json(200, statementBody([line(1, "ALLOCATION"), line(2, "CAPTURE")]));
  fetchMock = vi.fn(async (url: URL) =>
    String(url).includes("/identity/auth/validate")
      ? new Response(null, {
          status: 200,
          headers: {
            "X-User-Id": "7",
            "X-User-Roles": "FINANCE_TEAM",
            "X-User-Grants-Signed": "signed.jwt",
          },
        })
      : financeReply()
  );
  vi.stubGlobal("fetch", fetchMock);
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "info").mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("loading a wallet statement", () => {
  it("sends the EAT days as UTC instants, a 0-based page, and the signed grant", async () => {
    can.codes = new Set(["psp.ledger.view"]);
    const result = await loadWalletStatementAction({ walletId, ...period, page: 2, pageSize: 10 });
    expect(result).toMatchObject({
      success: true,
      data: { currency: "KES", openingAvailable: "50000.00" },
    });
    const [call] = financeCalls();
    expect(call.url.pathname).toBe(`/wallets/${walletId}/statement`);
    expect(Object.fromEntries(call.url.searchParams)).toEqual({
      from: "2026-11-30T21:00:00.000Z",
      to: "2026-12-07T21:00:00.000Z",
      page: "1",
      size: "10",
    });
    expect(call.headers["X-User-Grants-Signed"]).toBe("signed.jwt");
  });

  it("keeps an empty actor as null and reads the lines", async () => {
    can.codes = new Set(["psp.ledger.view"]);
    const result = await loadWalletStatementAction({ walletId, ...period, page: 1, pageSize: 10 });
    expect(result.success && result.data.lines.records.map((row) => row.actorId)).toEqual([
      9,
      null,
    ]);
  });

  it("refuses without ledger view, before any call", async () => {
    const result = await loadWalletStatementAction({ walletId, ...period, page: 1, pageSize: 10 });
    expect(result).toEqual({ success: false, message: "You can't view wallet statements" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("refuses a period Finance would refuse, before any call", async () => {
    can.codes = new Set(["psp.ledger.view"]);
    const result = await loadWalletStatementAction({
      walletId,
      fromDay: "2025-01-01",
      toDay: "2026-12-07",
      page: 1,
      pageSize: 10,
    });
    expect(result).toMatchObject({ success: false, message: "Choose at most 366 days" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("passes Finance's refusal on in plain words", async () => {
    can.codes = new Set(["psp.ledger.view"]);
    financeReply = () =>
      json(
        409,
        `{"resultCode":409,"success":false,"message":"Merchant wallet","errorCode":"WALLET_CONFLICT"}`
      );
    const result = await loadWalletStatementAction({ walletId, ...period, page: 1, pageSize: 10 });
    expect(result).toMatchObject({ success: false, error: { status: 409 } });
  });
});

describe("exporting a wallet statement", () => {
  it("needs ledger view and report view", async () => {
    can.codes = new Set(["psp.ledger.view"]);
    expect(
      await exportWalletStatementAction({ walletId, ...period, page: 1, pageSize: 10 })
    ).toEqual({
      success: false,
      error: "You can't export wallet statements",
    });
  });

  it("writes every movement as a CSV row with readable words", async () => {
    can.codes = new Set(["psp.ledger.view", "psp.report.view"]);
    const result = await exportWalletStatementAction({
      walletId,
      ...period,
      page: 1,
      pageSize: 10,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.filename).toMatch(/^wallet-statement-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(result.content).toContain("Budget added");
    expect(result.content).toContain("Spent");
    expect(result.content).toContain("KES 1,500");
    expect(result.content).not.toContain("1500.00");
  });
});

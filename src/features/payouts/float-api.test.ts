import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { createPayoutsApi } from "./api";

function clientReplying(data: unknown, resultCode = 200) {
  const request = vi.fn(async () => ({
    resultCode,
    success: resultCode < 400,
    message: resultCode < 400 ? "OK" : "Not found",
    data,
  }));
  return { client: { request } as unknown as ApiClient, request };
}

const fundingAccount = {
  id: 1,
  name: "M-Pesa B2C account",
  provider: { id: 1, code: "SAFKE", name: "Safaricom M-Pesa" },
  account_type: "B2C_SHORTCODE",
  identifier_masked: "••••••0100",
  currency: "KES",
  low_balance_threshold: "500000.00",
  version: "v1",
  available_balance: "450000.25",
  source: "BALANCE_QUERY",
  reported_at: "2026-11-13T10:00:00.000Z",
  below_threshold: true,
  stale: false,
  pending_balance_query: null,
};

describe("payout float API (PAY-07)", () => {
  it("maps masked funding accounts and keeps provider cents exact", async () => {
    const { client } = clientReplying({
      items: [fundingAccount],
      stale_after_seconds: 3600,
    });
    const result = await createPayoutsApi(client, "token").fundingAccounts();
    expect(result.staleAfterSeconds).toBe(3600);
    expect(result.accounts[0]).toMatchObject({
      identifierMasked: "••••••0100",
      availableBalance: "450000.25",
      lowBalanceThreshold: "500000.00",
      version: "v1",
    });
    expect(JSON.stringify(result)).not.toContain("600100");
  });

  it("rejects a raw funding-account identifier from the BFF", async () => {
    const { client } = clientReplying({
      items: [{ ...fundingAccount, identifier_masked: "600100" }],
      stale_after_seconds: 3600,
    });
    await expect(createPayoutsApi(client, "token").fundingAccounts()).rejects.toThrow();
  });

  it("sends the version, exact threshold and idempotency key on edits", async () => {
    const { client, request } = clientReplying({ ...fundingAccount, version: "v2" });
    await createPayoutsApi(client, "token").setFundingAccountThreshold(
      1,
      { low_balance_threshold: "600000", version: "v1" },
      "threshold-key-1"
    );
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "PATCH",
        path: "/payouts/funding-accounts/1/threshold",
        routeTemplate: "/payouts/funding-accounts/:id/threshold",
        body: { low_balance_threshold: "600000", version: "v1" },
        idempotencyKey: "threshold-key-1",
      }),
      expect.anything()
    );
  });

  it("requests a provider balance without treating the request as a report", async () => {
    const { client, request } = clientReplying({
      request_id: "float-query-1",
      status: "PENDING",
      requested_at: "2026-11-13T10:00:00.000Z",
    });
    await createPayoutsApi(client, "token").queryFundingAccountBalance(1, "query-key-1");
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/funding-accounts/1/balance-query",
        routeTemplate: "/payouts/funding-accounts/:id/balance-query",
        idempotencyKey: "query-key-1",
      }),
      expect.anything()
    );
  });
});

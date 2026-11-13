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

const route = {
  id: 1,
  country_code: "KE",
  destination_type: "MOBILE_MONEY",
  rail: "MOBILE_MONEY",
  destination_provider_id: 1,
  destination_provider: { id: 1, code: "SAFKE", name: "Safaricom M-Pesa" },
  payout_account_id: 1,
  payout_account: {
    id: 1,
    name: "M-Pesa B2C account",
    provider: { id: 1, code: "SAFKE", name: "Safaricom M-Pesa" },
    account_type: "B2C_SHORTCODE",
    identifier_masked: "••••••0100",
    currency: "KES",
    status: "ACTIVE",
  },
  min_amount: "10",
  max_amount: "150000",
  priority: 10,
  active: true,
  version: "route-v1",
};

const options = {
  countries: ["KE"],
  destination_types: ["MOBILE_MONEY", "BANK_ACCOUNT", "PESALINK_PHONE", "TILL", "PAYBILL"],
  rails: ["MOBILE_MONEY", "PESALINK", "BANK_EFT", "RTGS", "B2B"],
  providers: [
    {
      id: 1,
      code: "SAFKE",
      name: "Safaricom M-Pesa",
      provider_type: "MNO",
      country_code: "KE",
      status: "ACTIVE",
      version: "provider-v1",
    },
  ],
  funding_accounts: [
    {
      id: 1,
      name: "M-Pesa B2C account",
      provider: { id: 1, code: "SAFKE", name: "Safaricom M-Pesa" },
      account_type: "B2C_SHORTCODE",
      identifier_masked: "••••••0100",
      currency: "KES",
      status: "ACTIVE",
      version: "account-v1",
    },
  ],
  banks: [
    {
      id: 1,
      code: "01",
      name: "KCB Bank",
      country_code: "KE",
      pesalink_enabled: true,
      eft_enabled: true,
      status: "ACTIVE",
    },
  ],
};

describe("payout routing API (PAY-08)", () => {
  it("maps routes, preserves whole-unit strings, and rejects raw account identifiers", async () => {
    const { client } = clientReplying({ items: [route] });
    const result = await createPayoutsApi(client, "token").payoutRoutes();
    expect(result.items[0]).toMatchObject({
      destinationProviderId: 1,
      payoutAccountId: 1,
      minAmount: "10",
      maxAmount: "150000",
      version: "route-v1",
      payoutAccount: { identifierMasked: "••••••0100" },
    });
    expect(JSON.stringify(result)).not.toContain("600100");

    const unsafe = {
      items: [
        { ...route, payout_account: { ...route.payout_account, identifier_masked: "600100" } },
      ],
    };
    const unsafeApi = createPayoutsApi(clientReplying(unsafe).client, "token");
    await expect(unsafeApi.payoutRoutes()).rejects.toThrow();
  });

  it("maps service-supplied route options and bank rail support", async () => {
    const { client } = clientReplying(options);
    const result = await createPayoutsApi(client, "token").payoutRoutingOptions();
    expect(result).toMatchObject({
      countries: ["KE"],
      banks: [{ code: "01", pesalinkEnabled: true, eftEnabled: true }],
      providers: [{ status: "ACTIVE", version: "provider-v1" }],
      fundingAccounts: [{ identifierMasked: "••••••0100", version: "account-v1" }],
    });
  });

  it("sends a preview request without a raw destination and versions writes", async () => {
    const { client, request } = clientReplying({ route, funding_account: route.payout_account });
    const api = createPayoutsApi(client, "token");
    await api.previewPayoutRoute({
      country_code: "KE",
      destination_type: "MOBILE_MONEY",
      destination_provider_id: 1,
      amount: "25000",
    });
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "POST",
        path: "/payouts/routes/preview",
        routeTemplate: "/payouts/routes/preview",
        body: {
          country_code: "KE",
          destination_type: "MOBILE_MONEY",
          destination_provider_id: 1,
          amount: "25000",
        },
      }),
      expect.anything()
    );

    const write = clientReplying(route);
    await createPayoutsApi(write.client, "token").updatePayoutRoute(
      1,
      { ...route, version: "route-v1" },
      "route-edit-1"
    );
    expect(write.request).toHaveBeenCalledWith(
      expect.objectContaining({
        method: "PATCH",
        path: "/payouts/routes/1",
        routeTemplate: "/payouts/routes/:id",
        idempotencyKey: "route-edit-1",
      }),
      expect.anything()
    );

    await api.updatePayoutProviderStatus(
      1,
      { status: "DISABLED", reason: "Provider maintenance", version: "provider-v1" },
      "provider-status-1"
    );
    expect(request).toHaveBeenLastCalledWith(
      expect.objectContaining({
        method: "PATCH",
        path: "/payouts/providers/1/status",
        routeTemplate: "/payouts/providers/:id/status",
        idempotencyKey: "provider-status-1",
        body: { status: "DISABLED", reason: "Provider maintenance", version: "provider-v1" },
      }),
      expect.anything()
    );
  });
});

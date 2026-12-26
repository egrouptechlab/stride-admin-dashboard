import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { dashboardReply } from "@/lib/api/identity-transport";
import { createMerchantSetupApi, secretReplySchema, toApiClient } from "./setup-api";

const reply = (data: unknown) => ({ resultCode: 200, success: true, message: "OK", data });

const user = {
  id: 3,
  user_account_id: 11,
  username: "ann.owner",
  first_name: "Ann",
  middle_name: null,
  last_name: "Owner",
  email: "ann@acme.test",
  phone_number: null,
  job_title: null,
  status: "ACTIVE",
  status_description: null,
  account_status: "ACTIVE",
  account_status_description: "Active",
  portal_access_status: "BLOCKED",
  portal_access_status_description: "Lost device",
  locked: false,
  password_change_required: true,
  owner: true,
  roles: ["MERCHANT_ADMIN"],
  permissions: ["merchant.user.manage"],
  created_by: { id: 1, name: "Amina Njeri", at: "2026-12-01T08:00:00Z" },
  created_at: "2026-12-01T08:00:00Z",
  updated_at: "2026-12-01T08:00:00Z",
};

describe("merchant setup API: users and API keys", () => {
  it("asks identity for its largest page and keeps the merchant's full count", async () => {
    const request = vi.fn(async () =>
      reply({ items: [user], roles: [], page: 1, pageSize: 100, totalItems: 140, totalPages: 2 })
    );
    const users = await createMerchantSetupApi({ request } as unknown as ApiClient, "t").users(5);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/merchants/5/users",
        query: { page: 1, pageSize: 100 },
      }),
      expect.anything()
    );
    expect(users?.total).toBe(140);
    expect(users?.items[0]).toMatchObject({
      username: "ann.owner",
      accountStatusDescription: "Active",
      portalAccessStatus: "BLOCKED",
      portalAccessStatusDescription: "Lost device",
      permissions: ["merchant.user.manage"],
      createdBy: { name: "Amina Njeri" },
    });
  });

  it("counts what it got when the source doesn't page", async () => {
    const request = vi.fn(async () => reply({ items: [], roles: [] }));
    const clients = await createMerchantSetupApi(
      { request } as unknown as ApiClient,
      "t"
    ).apiClients(5);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ query: { page: 1, pageSize: 100 } }),
      expect.anything()
    );
    expect(clients).toEqual({ items: [], roles: [], total: 0 });
  });
});

describe("API keys from identity", () => {
  it("reads the client key from identity's camelCase reply", () => {
    const reply = dashboardReply({
      resultCode: 201,
      success: true,
      message: "Created",
      data: {
        client: {
          id: 4,
          name: "Shop integration",
          environment: "SANDBOX",
          clientKey: "sandbox_m12_9f2c4a1b0d3e5f67",
          accessTokenTtlSeconds: 3600,
          roles: ["MERCHANT_MAKER"],
          status: "ACTIVE",
          statusDescription: null,
          previousSecretExpiresAt: null,
          lastUsedAt: null,
          createdAt: "2026-12-21T09:00:00Z",
          updatedAt: "2026-12-21T09:00:00Z",
        },
        clientSecret: "shown-once",
      },
    }) as { data: unknown };

    const { client, client_secret } = secretReplySchema.parse(reply.data);

    expect(toApiClient(client).clientKey).toBe("sandbox_m12_9f2c4a1b0d3e5f67");
    expect(client_secret).toBe("shown-once");
  });
});

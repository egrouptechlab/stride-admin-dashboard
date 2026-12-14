import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { createAuditApi } from "./api";
import { actorLabel } from "./model";

function recordingClient() {
  const request = vi.fn(async () => ({
    resultCode: 200,
    success: true,
    message: "OK",
    data: {
      items: [],
      page: 1,
      pageSize: 25,
      totalItems: 0,
      totalPages: 0,
      totals: { all: 0, today: 0, last7Days: 0 },
    },
  }));
  return { client: { request } as unknown as ApiClient, request };
}

describe("audit API", () => {
  it("sends EAT calendar days as UTC instants, end exclusive (spec rule 8)", async () => {
    const { client, request } = recordingClient();
    await createAuditApi(client, "t").list({ fromDay: "2026-11-01", toDay: "2026-11-11" });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        path: "/audit-logs",
        query: expect.objectContaining({
          from: "2026-10-31T21:00:00.000Z",
          to: "2026-11-11T21:00:00.000Z",
        }),
      }),
      expect.anything()
    );
  });

  it("asks for one record's history by entity, newest first", async () => {
    const { client, request } = recordingClient();
    await createAuditApi(client, "t").history("user_account", 17);
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({
        query: expect.objectContaining({ entity_type: "user_account", entity_id: 17 }),
      }),
      expect.anything()
    );
  });

  it("reads identity's rows: an API-client actor and the 7-day total as sent", async () => {
    const request = vi.fn(async () => ({
      resultCode: 200,
      success: true,
      message: "OK",
      data: {
        items: [
          {
            id: 9,
            actor_type: "API_CLIENT",
            user_account_id: null,
            user_name: null,
            api_client_id: 4,
            api_client_name: "Checkout",
            organisation_id: 2,
            organisation_name: "Acme",
            channel: null,
            action: "API_CLIENT_ROTATED",
            entity_type: "organisation",
            entity_id: 2,
            old_values: null,
            new_values: { clientId: "abc" },
            ip_address: null,
            created_at: "2026-12-13T08:00:00Z",
          },
        ],
        page: 1,
        pageSize: 25,
        totalItems: 1,
        totalPages: 1,
        totals: { all: 3, today: 1, last7Days: 2 },
      },
    }));
    const page = await createAuditApi({ request } as unknown as ApiClient, "t").list({});
    expect(page.totals).toEqual({ all: 3, today: 1, last7Days: 2 });
    expect(actorLabel(page.items[0])).toBe("API client Checkout");
    expect(page.items[0].newValues).toEqual({ clientId: "abc" });
  });

  it("reads the filter options", async () => {
    const request = vi.fn(async () => ({
      resultCode: 200,
      success: true,
      message: "OK",
      data: { actions: ["MERCHANT_CREATED"], entity_types: ["organisation"] },
    }));
    const options = await createAuditApi({ request } as unknown as ApiClient, "t").options();
    expect(options).toEqual({ actions: ["MERCHANT_CREATED"], entityTypes: ["organisation"] });
    expect(request).toHaveBeenCalledWith(
      expect.objectContaining({ routeTemplate: "/audit-logs/options" }),
      expect.anything()
    );
  });
});

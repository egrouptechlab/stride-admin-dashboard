import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import type { ApiClient } from "@/lib/api/client";
import { createAuditApi } from "./api";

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
      totals: { all: 0, today: 0, last_7_days: 0, failed_logins_7_days: 0 },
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
});

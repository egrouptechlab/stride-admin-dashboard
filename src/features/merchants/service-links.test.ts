import { describe, expect, it, vi } from "vitest";
import type { ConfigMerchant } from "@/features/collections/config/model";
import { findServiceLink } from "./service-links";

const merchant = (patch: Partial<ConfigMerchant>): ConfigMerchant => ({
  id: 40,
  organisationId: 101,
  tradingName: "Acme Kenya",
  email: null,
  countryId: 1,
  countryName: "Kenya",
  identityStatus: "ACTIVE",
  merchantCode: "ACME01",
  industryMcc: null,
  system: false,
  deleted: false,
  createdAt: null,
  updatedAt: null,
  ...patch,
});

const page = (records: ConfigMerchant[]) => ({
  ok: true as const,
  data: { records, pageNumber: 1, pageSize: 100, totalRecords: records.length, totalPages: 1 },
});

describe("findServiceLink", () => {
  it("matches the organisation id, not the name", async () => {
    const merchants = vi
      .fn()
      .mockResolvedValue(
        page([merchant({ id: 39, organisationId: 7 }), merchant({ id: 40, organisationId: 101 })])
      );
    const link = await findServiceLink("collection", 101, "Acme Kenya", merchants);
    expect(link).toEqual({
      service: "collection",
      state: "linked",
      merchantId: 40,
      merchantCode: "ACME01",
      identityStatus: "ACTIVE",
    });
    expect(merchants).toHaveBeenCalledWith(
      { search: "Acme Kenya", merchantCode: "", identityStatus: "", page: 1 },
      100
    );
  });

  it("says the merchant is missing when the service has no copy, or only a deleted one", async () => {
    const merchants = vi.fn().mockResolvedValue(page([merchant({ deleted: true })]));
    expect(await findServiceLink("payout", 101, "Acme Kenya", merchants)).toEqual({
      service: "payout",
      state: "missing",
    });
  });

  it("passes on the service's error", async () => {
    const merchants = vi.fn().mockResolvedValue({
      ok: false,
      error: { endpoint: "GET /config/merchants", status: 503, message: "Unavailable", body: null },
    });
    expect(await findServiceLink("payout", 101, "Acme", merchants)).toEqual({
      service: "payout",
      state: "unavailable",
      message: "Unavailable",
    });
  });
});

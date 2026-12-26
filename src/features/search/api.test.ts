import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));

const services = vi.hoisted(() => ({
  lookup: { list: vi.fn(), record: vi.fn() },
  config: { merchants: vi.fn() },
  payout: { list: vi.fn(), payout: vi.fn() },
  finance: { entry: vi.fn() },
}));
vi.mock("@/features/collections/service/api", () => ({
  lookupApi: vi.fn(async () => services.lookup),
}));
vi.mock("@/features/collections/config/api", () => ({
  configApi: vi.fn(async () => services.config),
}));
vi.mock("@/features/payouts/service/api", () => ({
  payoutLookupApi: vi.fn(async () => services.payout),
}));
vi.mock("@/features/finance/service/api", () => ({
  financeReportsApi: vi.fn(async () => services.finance),
}));

import { runSearch, type SearchPermissions } from "./api";
import type { DetectedSearch } from "./detect";

const ALL: SearchPermissions = { merchant: true, collection: true, payout: true, ledger: true };
const NONE: SearchPermissions = {
  merchant: false,
  collection: false,
  payout: false,
  ledger: false,
};
const ok = (data: unknown) => ({ ok: true as const, data });
const err = () => ({ ok: false as const, error: { status: 503, message: "down" } });

beforeEach(() => {
  for (const method of Object.values(services.lookup)) method.mockReset();
  services.config.merchants.mockReset();
  for (const method of Object.values(services.payout)) method.mockReset();
  services.finance.entry.mockReset();
  services.lookup.list.mockResolvedValue(ok({ records: [] }));
  services.lookup.record.mockResolvedValue(err());
  services.config.merchants.mockResolvedValue(ok({ records: [] }));
  services.payout.list.mockResolvedValue(ok({ records: [] }));
  services.payout.payout.mockResolvedValue(err());
  services.finance.entry.mockResolvedValue(err());
});

describe("runSearch (spec X-03)", () => {
  it("searches collection-service's merchants when MERCHANT is detected and the caller may view", async () => {
    services.config.merchants.mockResolvedValue(
      ok({
        records: [
          {
            id: 2,
            tradingName: "Baraka",
            merchantCode: "BARAKA",
            email: null,
            identityStatus: "ACTIVE",
            createdAt: "2026-01-01T00:00:00Z",
          },
        ],
      })
    );
    const detected: DetectedSearch = { kinds: ["MERCHANT"], query: "Baraka" };
    const results = await runSearch(detected, ALL);
    expect(results).toEqual([
      {
        kind: "MERCHANT",
        id: "2",
        title: "Baraka",
        subtitle: "BARAKA",
        status: "ACTIVE",
        amount: null,
        currency: null,
        occurredAt: "2026-01-01T00:00:00Z",
      },
    ]);
    expect(services.config.merchants).toHaveBeenCalledWith(
      { search: "Baraka", merchantCode: "", identityStatus: "", page: 1 },
      5
    );
  });

  it("never asks a service the caller may not view", async () => {
    const detected: DetectedSearch = { kinds: ["MERCHANT"], query: "Baraka" };
    await runSearch(detected, NONE);
    expect(services.config.merchants).not.toHaveBeenCalled();
  });

  it("filters payment requests by reference code, never merchant reference, for REFERENCE", async () => {
    const detected: DetectedSearch = { kinds: ["REFERENCE"], reference: "482913859" };
    await runSearch(detected, ALL);
    expect(services.lookup.list).toHaveBeenCalledWith("requests", {
      referenceCode: "482913859",
      page: "0",
      size: "5",
    });
  });

  it("searches both payment requests and receipts by phone, and payouts never see a phone filter", async () => {
    const detected: DetectedSearch = { kinds: ["PHONE"], phone: "254722334455" };
    await runSearch(detected, ALL);
    expect(services.lookup.list).toHaveBeenCalledWith("requests", {
      msisdn: "254722334455",
      page: "0",
      size: "5",
    });
    expect(services.lookup.list).toHaveBeenCalledWith("receipts", {
      msisdn: "254722334455",
      page: "0",
      size: "5",
    });
    expect(services.payout.list).not.toHaveBeenCalled();
  });

  it("looks up a public id across requests, receipts and payouts in parallel", async () => {
    const detected: DetectedSearch = { kinds: ["PUBLIC_ID"], query: "d9b1-uuid" };
    await runSearch(detected, ALL);
    expect(services.lookup.record).toHaveBeenCalledWith("requests", "d9b1-uuid");
    expect(services.lookup.record).toHaveBeenCalledWith("receipts", "d9b1-uuid");
    expect(services.payout.payout).toHaveBeenCalledWith("d9b1-uuid");
  });

  it("reads a ledger entry by its numeric id only when it is one", async () => {
    const detected: DetectedSearch = { kinds: ["LEDGER_ENTRY"], query: "123" };
    await runSearch(detected, ALL);
    expect(services.finance.entry).toHaveBeenCalledWith(123);
  });

  it("loses only the failing service's results, not the whole search", async () => {
    services.lookup.list.mockImplementation(async (source: string) =>
      source === "requests" ? err() : ok({ records: [] })
    );
    const detected: DetectedSearch = { kinds: ["CLIENT_REFERENCE"], query: "ACME-001" };
    const results = await runSearch(detected, ALL);
    expect(results).toEqual([]);
    expect(services.payout.list).toHaveBeenCalled();
  });
});

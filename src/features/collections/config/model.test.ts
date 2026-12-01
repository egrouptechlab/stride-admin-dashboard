import { describe, expect, it } from "vitest";
import type { FeePlanTier } from "../service/model";
import { bandPrice, bandRange, sortBands } from "./model";
import { merchantPageSchema } from "./schemas";

const tier = (change: Partial<FeePlanTier>): FeePlanTier => ({
  id: 1,
  feePlanId: 1,
  feeType: "FLAT_BANDS",
  minAmount: "1",
  maxAmount: "1000",
  fixedFee: "10",
  feePercent: "0",
  minFee: "10",
  maxFee: "10",
  ...change,
});

describe("band labels", () => {
  it("names a band's amount range in the plan's currency", () => {
    expect(bandRange(tier({}), "KES")).toBe("KES 1 – 1,000");
    expect(bandRange(tier({ minAmount: "1001", maxAmount: null }), "KES")).toBe(
      "KES 1,001 and above"
    );
    expect(bandRange(tier({ minAmount: "2", maxAmount: "2" }), "KES")).toBe("Exactly KES 2");
    expect(bandRange(tier({ minAmount: null, maxAmount: null }), "KES")).toBe("Any amount");
  });

  it("states a flat fee without its caps", () => {
    expect(bandPrice(tier({}), "KES")).toBe("KES 10");
  });

  it("states a percentage with its minimum and cap", () => {
    expect(
      bandPrice(
        tier({ feeType: "PERCENT", fixedFee: "0", feePercent: "1.50", minFee: "5", maxFee: "200" }),
        "KES"
      )
    ).toBe("1.5% (min KES 5, max KES 200)");
    expect(
      bandPrice(
        tier({ feeType: "PERCENT", fixedFee: "10", feePercent: "1", minFee: "0", maxFee: null }),
        "KES"
      )
    ).toBe("KES 10 + 1%");
  });

  it("says when a band charges nothing", () => {
    expect(bandPrice(tier({ fixedFee: "0", feePercent: "0" }), "KES")).toBe("No fee");
  });

  it("orders bands by their lowest amount", () => {
    const bands = sortBands([tier({ id: 2, minAmount: "1001" }), tier({ id: 1, minAmount: "1" })]);
    expect(bands.map((band) => band.id)).toEqual([1, 2]);
  });
});

describe("merchant pages", () => {
  const merchant = {
    id: 1,
    organisationId: 1,
    tradingName: "Acme",
    email: null,
    countryId: 1,
    countryName: "Kenya",
    identityStatus: "ACTIVE",
    merchantCode: "M1",
    industryMcc: null,
    deleted: false,
    createdAt: "2026-11-01T08:00:00",
    updatedAt: "2026-11-02T08:00:00",
  };

  it("reads payout-service's page (`page` from 0) as collection-service's shape", () => {
    expect(
      merchantPageSchema.parse({
        content: [merchant],
        page: 0,
        size: 25,
        totalElements: 1,
        totalPages: 1,
      })
    ).toMatchObject({ records: [{ tradingName: "Acme" }], pageNumber: 1, totalRecords: 1 });
  });

  it("still reads Spring's own `number`", () => {
    expect(
      merchantPageSchema.parse({
        content: [merchant],
        number: 1,
        size: 25,
        totalElements: 30,
        totalPages: 2,
      })
    ).toMatchObject({ pageNumber: 2, totalRecords: 30 });
  });
});

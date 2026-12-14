import { describe, expect, it } from "vitest";
import { needsRetry, outcomeLook, outcomesByTarget, type DeliveryResult } from "./model";

const country: DeliveryResult = {
  kind: "COUNTRY",
  code: "KE",
  currency: { collection: "DELIVERED", payout: "UNREACHABLE", finance: "DELIVERED" },
  country: { collection: "DELIVERED", payout: "CURRENCY_NOT_DELIVERED" },
};

describe("reference delivery outcomes", () => {
  it("shows the country's outcome where it was sent and the currency's for Finance", () => {
    expect(outcomesByTarget(country)).toEqual({
      collection: "DELIVERED",
      payout: "CURRENCY_NOT_DELIVERED",
      finance: "DELIVERED",
    });
    expect(needsRetry(country)).toBe(true);
  });

  it("reads a currency delivery from its currency outcomes", () => {
    const currency: DeliveryResult = {
      kind: "CURRENCY",
      code: "KES",
      currency: { collection: "DELIVERED", payout: "DELIVERED", finance: "DELIVERED" },
      country: {},
    };
    expect(needsRetry(currency)).toBe(false);
  });

  it("labels identity's outcome codes, refusals included", () => {
    expect(outcomeLook("HTTP_409")).toEqual({ label: "Refused (409)", tone: "danger" });
    expect(outcomeLook("NOT_CONFIGURED")).toMatchObject({ tone: "neutral" });
    expect(outcomeLook("SOMETHING_NEW")).toEqual({ label: "SOMETHING_NEW", tone: "neutral" });
  });
});

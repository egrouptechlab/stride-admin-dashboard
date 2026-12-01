import { describe, expect, it } from "vitest";
import { fieldLabel } from "./field-label";

describe("fieldLabel", () => {
  it.each([
    ["merchantTransactionId", "Merchant transaction ID"],
    ["resultDescription", "Result description"],
    ["result_code", "Result code"],
    ["payoutAccountIdentifier", "Payout account identifier"],
    ["callbackURL", "Callback URL"],
    ["msisdnMasked", "MSISDN masked"],
    ["id", "ID"],
    ["createdAt", "Created at"],
    ["b2cShortcode", "B2C shortcode"],
  ])("%s → %s", (name, label) => expect(fieldLabel(name)).toBe(label));
});

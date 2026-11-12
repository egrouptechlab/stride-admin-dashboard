import { describe, expect, it } from "vitest";
import {
  isCidr,
  isHttpsUrl,
  isMcc,
  isMerchantCode,
  isServiceCode,
  unusedDays,
  windowsOverlap,
} from "./rules";

describe("collection identifiers (spec ONB-07)", () => {
  it("takes a merchant code of 3 to 8 capitals and digits starting with a letter", () => {
    expect(["ACME", "JUA", "BARAKA12", "A1B"].every(isMerchantCode)).toBe(true);
    expect(["AC", "acme", "1ACME", "ACME-1", "ACMEACMEA", "AC ME", ""].some(isMerchantCode)).toBe(
      false
    );
  });

  it("takes an MCC of exactly four digits", () => {
    expect(isMcc("5411")).toBe(true);
    expect(["541", "54111", "54a1", " 5411", ""].some(isMcc)).toBe(false);
  });

  it("takes a service code of capitals, digits and underscores", () => {
    expect(isServiceCode("ACME_SHOP")).toBe(true);
    expect(["AB", "acme_shop", "ACME SHOP", "ACME-SHOP"].some(isServiceCode)).toBe(false);
  });

  it("takes only https:// webhook URLs with a host", () => {
    expect(isHttpsUrl("https://acme.example/hooks")).toBe(true);
    expect(
      ["http://acme.example", "https://", "ftp://acme.example", "acme.example", "https:// x"].some(
        isHttpsUrl
      )
    ).toBe(false);
  });
});

describe("fee plan windows (spec ONB-07, ONB-08)", () => {
  const w = (from: string, to: string | null = null) => ({
    from: `${from}T00:00:00.000Z`,
    to: to ? `${to}T00:00:00.000Z` : null,
  });

  it("overlap when they share any instant, open ends running forever", () => {
    expect(windowsOverlap(w("2026-01-01", "2026-06-01"), w("2026-05-01", "2026-07-01"))).toBe(true);
    expect(windowsOverlap(w("2026-01-01"), w("2027-01-01"))).toBe(true);
    expect(windowsOverlap(w("2026-03-01", "2026-04-01"), w("2026-01-01"))).toBe(true);
  });

  it("don't overlap when one ends as the next starts", () => {
    expect(windowsOverlap(w("2026-01-01", "2026-06-01"), w("2026-06-01"))).toBe(false);
    expect(windowsOverlap(w("2026-06-01"), w("2026-01-01", "2026-06-01"))).toBe(false);
  });
});

describe("API client IP ranges (spec ONB-10)", () => {
  it("takes IPv4 and IPv6 CIDR ranges", () => {
    expect(
      ["196.201.214.0/24", "10.0.0.1/32", "0.0.0.0/0", "2001:db8::/32", "::1/128"].every(isCidr)
    ).toBe(true);
  });

  it("refuses addresses without a prefix, bad octets and out-of-range prefixes", () => {
    expect(
      [
        "196.201.214.0",
        "256.1.1.1/24",
        "10.0.0.1/33",
        "10.0.0/24",
        "2001:db8::/129",
        "2001:db8:::1/64",
        "",
        "any",
      ].some(isCidr)
    ).toBe(false);
  });
});

describe("unused API keys (spec ONB-10)", () => {
  const now = Date.parse("2026-11-12T09:00:00.000Z");

  it("counts whole days since the key was last used, or since it was made if never", () => {
    expect(unusedDays("2026-10-12T09:00:00.000Z", "2026-01-01T00:00:00.000Z", now)).toBe(31);
    expect(unusedDays(null, "2026-11-01T09:00:00.000Z", now)).toBe(11);
  });

  it("doesn't count a key used today", () => {
    expect(unusedDays("2026-11-12T08:00:00.000Z", "2026-01-01T00:00:00.000Z", now)).toBe(0);
  });
});

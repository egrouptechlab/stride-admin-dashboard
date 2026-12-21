import { describe, expect, it } from "vitest";
import { formatMoney, parseCentsAmount, parseWholeAmount } from "./money";

describe("parseWholeAmount", () => {
  it("reads whole amounts, with or without thousands separators", () => {
    expect(parseWholeAmount("12500")).toBe("12500");
    expect(parseWholeAmount(" 12,500 ")).toBe("12500");
    expect(parseWholeAmount("1 250 000")).toBe("1250000");
    expect(parseWholeAmount("0007")).toBe("7");
  });

  it("refuses fractions, exponents, signs and text", () => {
    for (const input of ["12500.50", "12500.", "1e3", "-5", "+5", "12,50a", "", "   ", "١٢"])
      expect(parseWholeAmount(input)).toBeNull();
  });

  it("refuses misplaced separators", () => {
    expect(parseWholeAmount("12,50")).toBeNull();
    expect(parseWholeAmount(",500")).toBeNull();
  });

  it("keeps amounts beyond the float-safe range exact", () => {
    expect(parseWholeAmount("90,071,992,547,409,931")).toBe("90071992547409931");
  });

  it("applies the minimum when one is given", () => {
    expect(parseWholeAmount("0", { min: BigInt(1) })).toBeNull();
    expect(parseWholeAmount("1", { min: BigInt(1) })).toBe("1");
  });
});

describe("parseCentsAmount", () => {
  it("reads whole amounts and up to two decimals, exactly", () => {
    expect(parseCentsAmount("79,980.5")).toBe("79980.50");
    expect(parseCentsAmount("0.01")).toBe("0.01");
    expect(parseCentsAmount(" 12,500 ")).toBe("12500");
    expect(parseCentsAmount("12500.00")).toBe("12500");
  });

  it("refuses zero, a third decimal, signs, exponents and misplaced separators", () => {
    for (const input of ["0", "0.00", "1.005", "-5", "1e3", "12,50.5", "5.", ".5", "", "1.2.3"])
      expect(parseCentsAmount(input)).toBeNull();
  });
});

describe("formatMoney", () => {
  it("shows the currency code and thousands separators, no decimals", () => {
    expect(formatMoney("12500", "KES")).toBe("KES 12,500");
    expect(formatMoney("0", "KES")).toBe("KES 0");
    expect(formatMoney(999, "UGX")).toBe("UGX 999");
  });

  it("accepts the services' DECIMAL strings with a zero fraction", () => {
    expect(formatMoney("12500.00", "KES")).toBe("KES 12,500");
  });

  it("never hides a non-zero fraction", () => {
    expect(formatMoney("12500.5", "KES")).toBe("KES 12,500.50");
  });

  it("marks negative amounts with a minus sign before the code", () => {
    expect(formatMoney("-1200", "KES")).toBe("−KES 1,200");
  });

  it("stays exact beyond the float-safe range", () => {
    expect(formatMoney(BigInt("90071992547409931"), "KES")).toBe("KES 90,071,992,547,409,931");
    expect(formatMoney("90071992547409931", "KES")).toBe("KES 90,071,992,547,409,931");
  });

  it("refuses unsafe numbers and garbage instead of showing a wrong amount", () => {
    expect(formatMoney(2 ** 53 + 2, "KES")).toBe("—");
    expect(formatMoney(12.5, "KES")).toBe("—");
    expect(formatMoney("12,500", "KES")).toBe("—");
    expect(formatMoney("abc", "KES")).toBe("—");
  });
});

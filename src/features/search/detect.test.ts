import { describe, expect, it } from "vitest";
import { detectSearch } from "./detect";

const kinds = (input: string) => detectSearch(input).kinds;

describe("detectSearch (spec X-03)", () => {
  it("reads a reference as typed, without spaces, dashes or non-breaking spaces", () => {
    expect(detectSearch("482 913 859")).toMatchObject({
      kinds: ["REFERENCE"],
      reference: "482913859",
    });
    expect(kinds("482-913-859")).toEqual(["REFERENCE"]);
    expect(kinds("482 913 859")).toEqual(["REFERENCE"]);
  });

  it("refuses a 9–11 digit code that fails the Damm check, without searching", () => {
    expect(detectSearch("482913858")).toEqual({ kinds: [], invalidReference: true });
  });

  it("reads Kenyan mobile numbers into E.164 digits", () => {
    for (const input of ["0712 345 678", "+254 712 345678", "254712345678", "0110-123-457"])
      expect(detectSearch(input)).toMatchObject({ kinds: ["PHONE"] });
    expect(detectSearch("0712345678").phone).toBe("254712345678");
    expect(detectSearch("+254110123456").phone).toBe("254110123456");
  });

  it("searches both when a number could be a phone and a reference", () => {
    // 0712345672 is a valid mobile number and passes the Damm check.
    expect(detectSearch("0712345672")).toMatchObject({ kinds: ["PHONE", "REFERENCE"] });
  });

  it("never treats a bare 9-digit code as a phone number", () => {
    expect(kinds("712044963")).toEqual(["REFERENCE"]);
  });

  it("reads provider receipts, upper-casing what was typed", () => {
    expect(detectSearch("sjk3l9xq2p")).toMatchObject({
      kinds: ["RECEIPT", "CLIENT_REFERENCE"],
      query: "SJK3L9XQ2P",
    });
  });

  it("reads public ids and ledger entry ids", () => {
    expect(kinds("0193a2c0-5a6b-7c8d-9e0f-1a2b3c4d5e6f")).toEqual(["PUBLIC_ID"]);
    expect(detectSearch("LE-70412")).toMatchObject({ kinds: ["LEDGER_ENTRY"], query: "70412" });
    expect(kinds("le70412")).toEqual(["LEDGER_ENTRY"]);
  });

  it("searches merchants by name or code, and client references", () => {
    expect(kinds("Acme Traders")).toEqual(["MERCHANT"]);
    expect(kinds("ACME")).toEqual(["MERCHANT", "CLIENT_REFERENCE"]);
    expect(kinds("PAYROLL-NOV-014")).toEqual(["CLIENT_REFERENCE", "MERCHANT"]);
  });

  it("ignores input too short or too long to mean anything", () => {
    expect(kinds("a")).toEqual([]);
    expect(kinds("   ")).toEqual([]);
    expect(kinds("x".repeat(101))).toEqual([]);
  });
});

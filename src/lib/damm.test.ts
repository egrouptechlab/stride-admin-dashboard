import { describe, expect, it } from "vitest";
import { dammCheckDigit, isDammValid } from "./damm";

describe("Damm check", () => {
  it("accepts codes whose last digit is their check digit", () => {
    for (const code of ["482913859", "712044963", "309582173", "9012345677"])
      expect(isDammValid(code)).toBe(true);
    expect(dammCheckDigit("48291385")).toBe(9);
  });

  it("catches every single wrong digit", () => {
    const code = "482913859";
    for (let position = 0; position < code.length; position++)
      for (let digit = 0; digit <= 9; digit++) {
        if (String(digit) === code[position]) continue;
        const typo = code.slice(0, position) + digit + code.slice(position + 1);
        expect(isDammValid(typo), typo).toBe(false);
      }
  });

  it("catches every swap of neighbouring digits", () => {
    const code = "9012345677";
    for (let position = 0; position < code.length - 1; position++) {
      if (code[position] === code[position + 1]) continue;
      const swapped =
        code.slice(0, position) + code[position + 1] + code[position] + code.slice(position + 2);
      expect(isDammValid(swapped), swapped).toBe(false);
    }
  });

  it("refuses anything that isn't all digits", () => {
    for (const input of ["", "48291385a", "482 913 859", "-482913859"])
      expect(isDammValid(input)).toBe(false);
  });
});

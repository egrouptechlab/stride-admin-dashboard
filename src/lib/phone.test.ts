import { describe, expect, it } from "vitest";
import {
  formatPhoneInput,
  formatStoredPhone,
  isStoredPhone,
  phoneDigitsField,
  phoneProblem,
  toStoredPhone,
} from "./phone";

describe("phone numbers", () => {
  it("stores Kenyan numbers in their local form, however they are typed", () => {
    for (const typed of ["0712345678", "0712 345 678", "+254712345678", "+254 712 345678"])
      expect(toStoredPhone(typed)).toBe("0712345678");
    expect(toStoredPhone("+254110123456")).toBe("0110123456");
  });

  it("stores other countries as country code and number, when they fit", () => {
    expect(toStoredPhone("+256712345678")).toBe("256712345678");
    expect(toStoredPhone("+255712345678")).toBe("255712345678");
    // Twelve characters is the API's limit; a longer number is refused, not truncated.
    expect(toStoredPhone("+4915123456789")).toBeUndefined();
    expect(phoneProblem("+4915123456789")).toBe("This number is too long to save");
  });

  it("rejects numbers that are not valid", () => {
    expect(toStoredPhone("0712")).toBeUndefined();
    expect(toStoredPhone("")).toBeUndefined();
    expect(phoneProblem("12345")).toBe("Enter a valid phone number");
  });

  it("recognises the stored form and nothing else", () => {
    expect(isStoredPhone("0712345678")).toBe(true);
    expect(isStoredPhone("256712345678")).toBe(true);
    expect(isStoredPhone("+254712345678")).toBe(false);
    expect(isStoredPhone("0712 345 678")).toBe(false);
    expect(isStoredPhone("0712")).toBe(false);
  });

  it("formats Kenyan numbers as 0717 176 167 while they are typed or pasted", () => {
    expect(formatPhoneInput("0717176167", "KE")).toBe("0717 176 167");
    expect(formatPhoneInput("0717", "KE")).toBe("0717");
    expect(formatPhoneInput("07171", "KE")).toBe("0717 1");
    expect(formatPhoneInput("0717 1761", "KE")).toBe("0717 176 1");
    // Pasted in international form, or typed without the leading 0.
    expect(formatPhoneInput("+254 717 176167", "KE")).toBe("0717 176 167");
    expect(formatPhoneInput("717176167", "KE")).toBe("0717 176 167");
    // Extra digits are dropped rather than run past ten.
    expect(formatPhoneInput("07171761679", "KE")).toBe("0717 176 167");
    expect(formatPhoneInput("", "KE")).toBe("");
  });

  it("formats other countries their own way and stores them with the country code", () => {
    expect(formatPhoneInput("0712345678", "UG")).toBe("0712 345678");
    expect(toStoredPhone("0712 345678", "UG")).toBe("256712345678");
  });
});

describe("identity phone numbers", () => {
  it("stores digits only, never a plus or a local 0", () => {
    expect(phoneDigitsField.parse("0712 345 678")).toBe("254712345678");
    expect(phoneDigitsField.parse("+254712345678")).toBe("254712345678");
    expect(phoneDigitsField.parse("254712345678")).toBe("254712345678");
    expect(phoneDigitsField.parse("+256 712 345 678")).toBe("256712345678");
  });

  it("keeps blank as blank and refuses what it can't read", () => {
    expect(phoneDigitsField.parse("  ")).toBe("");
    const refused = phoneDigitsField.safeParse("12345");
    expect(refused.success).toBe(false);
    expect(refused.error?.issues[0].message).toMatch(/valid phone number/);
  });

  it("shows a stored number in international form", () => {
    expect(formatStoredPhone("254712345678")).toBe("+254 712 345678");
    expect(formatStoredPhone("0711000111")).toBe("+254 711 000111");
    expect(formatStoredPhone("12")).toBe("12");
    expect(formatStoredPhone(null)).toBeNull();
  });
});

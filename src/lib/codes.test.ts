import { describe, expect, it } from "vitest";
import { CODE_PATTERN, toCode } from "./codes";

describe("codes", () => {
  it("turns what's typed into a code", () => {
    expect(toCode("test role")).toBe("TEST_ROLE");
    expect(toCode("Test-Role 2")).toBe("TEST_ROLE_2");
    expect(toCode("referral.export!")).toBe("REFERRALEXPORT");
    expect(toCode("PROGRAMME_OFFICER")).toBe("PROGRAMME_OFFICER");
  });

  it("accepts codes that start with a letter", () => {
    expect(CODE_PATTERN.test("TEST_ROLE")).toBe(true);
    expect(CODE_PATTERN.test("2ND_ROLE")).toBe(false);
    expect(CODE_PATTERN.test("T")).toBe(false);
  });
});

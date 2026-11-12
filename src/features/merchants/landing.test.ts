import { describe, expect, it } from "vitest";
import { capturedProfileHref, profileLanding } from "./landing";

describe("after capture (spec ONB-03 → ONB-04)", () => {
  it("sends the new merchant's profile a captured flag", () => {
    expect(capturedProfileHref(42)).toBe("/onboarding/merchants/42?captured=1");
  });

  it("opens Documents and checks with a next-step notice when just captured", () => {
    expect(profileLanding("1")).toEqual({
      tab: "documents",
      notice: "Merchant captured. Next, upload their KYB documents.",
    });
  });

  it("opens Overview with no notice otherwise, whatever else the query holds", () => {
    const plain = { tab: "overview", notice: "" };
    expect(profileLanding(undefined)).toEqual(plain);
    expect(profileLanding("0")).toEqual(plain);
    expect(profileLanding(["1", "1"])).toEqual(plain);
  });
});

describe("opening a profile on a tab", () => {
  it("opens Documents and checks from a list's menu, without the capture notice", () => {
    expect(profileLanding(undefined, "documents")).toEqual({ tab: "documents", notice: "" });
  });

  it("ignores a tab it doesn't know", () => {
    expect(profileLanding(undefined, "secrets")).toEqual({ tab: "overview", notice: "" });
  });
});

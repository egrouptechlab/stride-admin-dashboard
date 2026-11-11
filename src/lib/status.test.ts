import { describe, expect, it } from "vitest";
import { statusLook } from "./status";

const payout = {
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
} as const;

describe("statusLook", () => {
  it("uses the module's label and tone for a known value", () => {
    expect(statusLook(payout, "SUCCESS")).toEqual({ label: "Paid", tone: "success" });
  });

  it("shows a value the services added later as a neutral, readable label", () => {
    expect(statusLook(payout, "PARTIALLY_RETURNED")).toEqual({
      label: "Partially returned",
      tone: "neutral",
    });
  });

  it("never offers an inherited object key as a status", () => {
    expect(statusLook(payout, "constructor")).toEqual({ label: "Constructor", tone: "neutral" });
  });
});

import { describe, expect, it } from "vitest";
import { takesPushes } from "./providers";

describe("whether a paybill takes new pushes (spec COL-06)", () => {
  it("needs both the paybill and its provider active", () => {
    expect(takesPushes({ status: "ACTIVE" }, { status: "ACTIVE" })).toEqual({
      ok: true,
      why: null,
    });
    expect(takesPushes({ status: "ACTIVE" }, { status: "DISABLED" })).toEqual({
      ok: false,
      why: "Paybill disabled",
    });
    expect(takesPushes({ status: "DISABLED" }, { status: "ACTIVE" })).toEqual({
      ok: false,
      why: "Provider disabled",
    });
  });
});

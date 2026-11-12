import { describe, expect, it } from "vitest";
import { dayParam, enumParam, idParam, textParam } from "./url-params";

describe("list filters from a link's query (dashboard → lists)", () => {
  it("takes an EAT day only in YYYY-MM-DD form", () => {
    expect(dayParam("2026-11-12")).toBe("2026-11-12");
    expect(dayParam("12/11/2026")).toBeUndefined();
    expect(dayParam(["2026-11-12", "2026-11-13"])).toBeUndefined();
    expect(dayParam(undefined)).toBeUndefined();
  });

  it("takes only a value from the allowed set", () => {
    expect(enumParam("DEAD", ["FAILED", "DEAD"] as const)).toBe("DEAD");
    expect(enumParam("dead", ["FAILED", "DEAD"] as const)).toBeUndefined();
  });

  it("takes a positive whole id", () => {
    expect(idParam("5")).toBe(5);
    expect(idParam("0")).toBeUndefined();
    expect(idParam("5; drop")).toBeUndefined();
  });

  it("takes text up to a length", () => {
    expect(textParam("Pwani Water", 40)).toBe("Pwani Water");
    expect(textParam("x".repeat(50), 40)).toHaveLength(40);
  });
});

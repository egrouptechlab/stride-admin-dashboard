import { describe, expect, it } from "vitest";
import { bandProblems, formatBps, type BandInput } from "./fee-plans";

const band = (over: Partial<BandInput> = {}): BandInput => ({
  minAmount: "1",
  maxAmount: "1000",
  fixedFee: "0",
  percentBps: "150",
  minFee: "5",
  maxFee: "200",
  ...over,
});

describe("fee plan bands (spec COL-07, decided 2026-11-12)", () => {
  it("accepts whole-money bands that don't overlap, with gaps and an open last band", () => {
    expect(bandProblems([band(), band({ minAmount: "2000", maxAmount: "" })])).toEqual([]);
  });

  it("needs at least one band", () => {
    expect(bandProblems([])).toEqual([
      { index: -1, field: "bands", message: "Add at least one band" },
    ]);
  });

  it("refuses fractions, separators and negative money", () => {
    for (const value of ["10.5", "1,000", "-5", "1e3", ""])
      expect(bandProblems([band({ fixedFee: value })])).toContainEqual({
        index: 0,
        field: "fixedFee",
        message: "Whole units, e.g. 25",
      });
  });

  it("keeps the percentage between 0 and 100% in basis points", () => {
    expect(bandProblems([band({ percentBps: "10001" })])).toContainEqual({
      index: 0,
      field: "percentBps",
      message: "0 to 10000 basis points (100%)",
    });
    expect(bandProblems([band({ percentBps: "1.5" })])[0]?.field).toBe("percentBps");
  });

  it("needs max amount ≥ min amount and max fee ≥ min fee", () => {
    expect(bandProblems([band({ minAmount: "500", maxAmount: "100" })])).toContainEqual({
      index: 0,
      field: "maxAmount",
      message: "At least the minimum amount",
    });
    expect(bandProblems([band({ minFee: "50", maxFee: "10" })])).toContainEqual({
      index: 0,
      field: "maxFee",
      message: "At least the minimum fee",
    });
  });

  it("refuses two bands starting at the same amount, and overlapping ranges", () => {
    expect(bandProblems([band(), band({ maxAmount: "5000" })])).toContainEqual({
      index: 1,
      field: "minAmount",
      message: "Another band starts at this amount",
    });
    expect(
      bandProblems([band({ maxAmount: "" }), band({ minAmount: "500", maxAmount: "900" })])
    ).toContainEqual({
      index: 1,
      field: "minAmount",
      message: "Overlaps another band",
    });
  });
});

describe("basis points as a percentage", () => {
  it("shows 150 as 1.50%", () => {
    expect(formatBps(150)).toBe("1.50%");
    expect(formatBps(0)).toBe("0.00%");
    expect(formatBps(10000)).toBe("100.00%");
  });
});

import { describe, expect, it } from "vitest";
import { shareOf, sparkSegments } from "./metrics";

// The drawing rules behind breakdown bars and the period statement's trend lines. Every figure
// shown comes from the BFF; these only size marks.

describe("shareOf", () => {
  it("is a part's share of the total in percent, worked on exact amounts", () => {
    expect(shareOf("250", "1000")).toBe(25);
    expect(shareOf(1, 3)).toBeCloseTo(33.3, 1);
    // Beyond 2^53 a Number would round both to the same value.
    expect(shareOf("9007199254740993", "18014398509481986")).toBe(50);
  });

  it("is zero against a zero total, and never runs past the track", () => {
    expect(shareOf("10", "0")).toBe(0);
    expect(shareOf(12, 10)).toBe(100);
    expect(shareOf("-5", "10")).toBe(0);
  });
});

describe("sparkSegments", () => {
  it("scales values across the width and up the height, highest at the top", () => {
    expect(sparkSegments([0, 5, 10], 0, 10)).toEqual([
      [
        [0, 32],
        [50, 16],
        [100, 0],
      ],
    ]);
  });

  it("breaks the line where a bucket has nothing to show", () => {
    expect(sparkSegments([1, null, 3, 4], 0, 4)).toEqual([
      [[0, 24]],
      [
        [66.67, 8],
        [100, 0],
      ],
    ]);
  });

  it("draws a flat series across the middle, and a single bucket as a point", () => {
    expect(sparkSegments([7, 7], 7, 7)).toEqual([
      [
        [0, 16],
        [100, 16],
      ],
    ]);
    expect(sparkSegments([3], 0, 3)).toEqual([[[50, 0]]]);
  });

  it("has nothing to draw without values", () => {
    expect(sparkSegments([], 0, 0)).toEqual([]);
    expect(sparkSegments([null, null], 0, 0)).toEqual([]);
  });
});

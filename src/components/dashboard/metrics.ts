/**
 * Sizing rules for the dashboards' marks: a breakdown row's bar and the period statement's trend
 * lines. They size marks only; every figure shown is the BFF's, formatted from its exact string.
 */

const ZERO = BigInt(0);
const exact = (value: string | number) =>
  typeof value === "number" ? BigInt(Math.round(value)) : BigInt(value);

/**
 * A part's share of a total in percent, to one decimal, worked on exact whole amounts so money
 * beyond 2^53 sizes correctly. Zero against a zero total; held between 0 and 100.
 */
export function shareOf(part: string | number, total: string | number): number {
  const whole = exact(total);
  if (whole <= ZERO) return 0;
  const tenths = Number((exact(part) * BigInt(1000)) / whole) / 10;
  return Math.min(100, Math.max(0, tenths));
}

/** The trend line's box: 100 wide, 32 high, drawn with `preserveAspectRatio="none"`. */
const WIDTH = 100;
const HEIGHT = 32;
const round = (value: number) => Math.round(value * 100) / 100;

/**
 * A series as line segments in the trend box: spread across the width, highest value at the top,
 * broken wherever a bucket has nothing (`null`). A flat series runs across the middle.
 */
export function sparkSegments(
  values: readonly (number | null)[],
  min: number,
  max: number
): [number, number][][] {
  const segments: [number, number][][] = [];
  let current: [number, number][] = [];
  values.forEach((value, index) => {
    if (value === null) {
      if (current.length) segments.push(current);
      current = [];
      return;
    }
    const x = values.length === 1 ? WIDTH / 2 : (index / (values.length - 1)) * WIDTH;
    const y = max === min ? HEIGHT / 2 : HEIGHT - ((value - min) / (max - min)) * HEIGHT;
    current.push([round(x), round(y)]);
  });
  if (current.length) segments.push(current);
  return segments;
}

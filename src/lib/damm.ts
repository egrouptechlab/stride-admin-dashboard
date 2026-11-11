/**
 * The Damm check digit on reference codes (spec glossary): it catches every single wrong digit
 * and every swap of neighbouring digits, so most typos are refused before any lookup.
 */
const TABLE: readonly (readonly number[])[] = [
  [0, 3, 1, 7, 5, 9, 8, 6, 4, 2],
  [7, 0, 9, 2, 1, 5, 4, 8, 6, 3],
  [4, 2, 0, 6, 8, 7, 1, 3, 5, 9],
  [1, 7, 5, 0, 9, 8, 3, 4, 2, 6],
  [6, 1, 2, 3, 0, 4, 5, 9, 7, 8],
  [3, 6, 7, 4, 2, 0, 9, 5, 8, 1],
  [5, 8, 6, 9, 7, 2, 0, 1, 3, 4],
  [8, 9, 4, 5, 3, 6, 2, 0, 1, 7],
  [9, 4, 3, 8, 6, 1, 7, 2, 0, 5],
  [2, 5, 8, 1, 4, 3, 6, 7, 9, 0],
];

const interim = (digits: string) =>
  [...digits].reduce((state, digit) => TABLE[state][Number(digit)], 0);

/** The check digit to append to `digits` (all digits). */
export function dammCheckDigit(digits: string): number {
  if (!/^\d+$/.test(digits)) throw new Error("Digits only");
  return interim(digits);
}

/** Whether `code` (all digits, check digit last) passes the Damm check. */
export function isDammValid(code: string): boolean {
  return /^\d+$/.test(code) && interim(code) === 0;
}

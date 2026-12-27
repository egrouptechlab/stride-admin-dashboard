/**
 * Money in the portal is whole units of the currency (spec rule 5). Amounts travel as decimal
 * strings and are handled as strings or `bigint`, never as floating-point numbers, so large values
 * stay exact and nothing is rounded on the way to the screen.
 */

/** Digits with optional thousands separators (comma or space) in the right places. */
const GROUPED = /^\d{1,3}(?:[, ]\d{3})+$/;
const PLAIN = /^\d+$/;

/**
 * Reads an amount someone typed into a canonical whole-unit string (`"12,500"` → `"12500"`), or
 * `null` when it isn't a whole, non-negative amount: fractions, signs, exponents and stray
 * characters are refused rather than corrected.
 */
export function parseWholeAmount(input: string, options: { min?: bigint } = {}): string | null {
  const text = input.trim();
  if (!PLAIN.test(text) && !GROUPED.test(text)) return null;
  const value = BigInt(text.replace(/[, ]/g, ""));
  if (options.min !== undefined && value < options.min) return null;
  return value.toString();
}

/** An amount as the API sends it: a decimal string, possibly `"12500.00"` from a DECIMAL column. */
const API_AMOUNT = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;

const group = (digits: string) => digits.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

/** `amount` in cents (`bigint`), or `null` if it isn't an API amount `formatMoney` can show exactly. */
function toCents(amount: string): bigint | null {
  const match = API_AMOUNT.exec(amount.trim());
  if (!match) return null;
  const [, sign, whole, fraction = ""] = match;
  const cents = BigInt(whole) * BigInt(100) + BigInt(fraction.padEnd(2, "0"));
  return sign === "-" ? -cents : cents;
}

/**
 * Adds two decimal amount strings exactly, in cents (never as floating-point), for a balance's
 * available and reserved amounts. `null` if either isn't an amount `formatMoney` can show exactly.
 */
export function addMoney(a: string, b: string): string | null {
  const centsA = toCents(a);
  const centsB = toCents(b);
  if (centsA === null || centsB === null) return null;
  const total = centsA + centsB;
  const negative = total < BigInt(0);
  const absolute = negative ? -total : total;
  const whole = absolute / BigInt(100);
  const cents = absolute % BigInt(100);
  const text = cents === BigInt(0) ? whole.toString() : `${whole}.${cents.toString().padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/**
 * Sums decimal amount strings exactly, in cents, for a period's total over the rows read (never
 * across a page the caller didn't actually fetch). A missing or unreadable amount counts as zero,
 * matching how a missing field is treated everywhere else money is summed in the portal.
 */
export function sumMoney(amounts: (string | null | undefined)[]): string {
  const total = amounts.reduce((sum, amount) => {
    const cents = amount == null ? null : toCents(amount);
    return sum + (cents ?? BigInt(0));
  }, BigInt(0));
  const negative = total < BigInt(0);
  const absolute = negative ? -total : total;
  const whole = absolute / BigInt(100);
  const cents = absolute % BigInt(100);
  const text = cents === BigInt(0) ? whole.toString() : `${whole}.${cents.toString().padStart(2, "0")}`;
  return negative ? `-${text}` : text;
}

/**
 * Shows an amount with its currency code and thousands separators: `KES 12,500`, `−KES 1,200`.
 * A zero fraction from a DECIMAL column is dropped; a non-zero one is shown (`KES 12,500.50`)
 * because hiding money would be worse than an untidy figure. Anything that can't be shown
 * exactly (an unsafe number, a fraction in a JS number, text) renders as "—".
 */
export function formatMoney(amount: string | bigint | number, currency: string): string {
  let text: string;
  if (typeof amount === "bigint") text = amount.toString();
  else if (typeof amount === "number") {
    if (!Number.isSafeInteger(amount)) return "—";
    text = String(amount);
  } else text = amount.trim();
  const match = API_AMOUNT.exec(text);
  if (!match) return "—";
  const [, sign, whole, fraction = ""] = match;
  const units = group(BigInt(whole).toString());
  const cents = /^0*$/.test(fraction) ? "" : `.${fraction.padEnd(2, "0")}`;
  const negative = sign === "-" && !(/^0+$/.test(whole) && cents === "");
  return `${negative ? "−" : ""}${currency} ${units}${cents}`;
}

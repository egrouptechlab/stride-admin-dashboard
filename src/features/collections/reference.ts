/**
 * Reference codes and posting age (spec COL-01, COL-02). Shared by the lookup form, its Server
 * Action and the mock BFF; the collection service checks codes again.
 */
import { isDammValid } from "@/lib/damm";

/** `ck_payment_reference_code`: 6–12 digits, first not zero (decided over the spec's 9–11). */
const SHAPE = /^[1-9]\d{5,11}$/;
/** What customers type between digit groups: spaces, dashes and non-breaking spaces. */
const SEPARATORS = /[\s -]/g;

export type ParsedReference = { ok: true; code: string } | { ok: false; message: string };

/** A code as the customer typed it → its digits, or why it can't be looked up. */
export function parseReference(typed: string): ParsedReference {
  const code = typed.replace(SEPARATORS, "");
  if (!code) return { ok: false, message: "Enter the reference code" };
  if (!SHAPE.test(code))
    return { ok: false, message: "A reference code has 6 to 12 digits and doesn't start with 0" };
  if (!isDammValid(code)) return { ok: false, message: "Invalid reference" };
  return { ok: true, code };
}

/** `482913859` → `482 913 859`: groups of three from the left, for reading aloud. */
export const groupReference = (code: string) => code.replace(/(\d{3})(?=\d)/g, "$1 ");

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * How long a received payment has waited for its ledger entry ("not yet posted", COL-01), or null
 * once it is posted.
 */
export function notPostedFor(
  payment: { ledgerEntryId: number | null; receivedAt: string },
  now: Date = new Date()
): string | null {
  if (payment.ledgerEntryId !== null) return null;
  const age = Math.max(0, now.getTime() - Date.parse(payment.receivedAt));
  if (age < MINUTE) return "under a minute";
  if (age < HOUR) return `${Math.floor(age / MINUTE)} min`;
  if (age < DAY) return `${Math.floor(age / HOUR)} h`;
  const days = Math.floor(age / DAY);
  return `${days} day${days === 1 ? "" : "s"}`;
}

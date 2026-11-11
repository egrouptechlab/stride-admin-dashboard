import { parsePhoneNumberFromString } from "libphonenumber-js";
import { isDammValid } from "@/lib/damm";

/** What a search can look for (contract → Search → Detected). */
export type SearchKind =
  | "REFERENCE"
  | "PHONE"
  | "RECEIPT"
  | "PUBLIC_ID"
  | "LEDGER_ENTRY"
  | "MERCHANT"
  | "CLIENT_REFERENCE";

export interface DetectedSearch {
  /** Every kind to search, most specific first; empty when there is nothing to search. */
  kinds: SearchKind[];
  /** The input tidied for the kinds found: upper-cased receipts, the entry id without "LE-". */
  query?: string;
  /** The reference code without separators, when `REFERENCE` is a kind. */
  reference?: string;
  /** E.164 digits without "+", when `PHONE` is a kind (never logged or put in a URL). */
  phone?: string;
  /** 9–11 digits that fail the Damm check: refused without searching (spec X-03). */
  invalidReference?: true;
}

const MAX_LENGTH = 100;
const SEPARATORS = /[\s -]/g;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEDGER_ENTRY = /^LE-?(\d{1,19})$/i;
const RECEIPT = /^(?=.*[A-Z])(?=.*\d)[A-Z0-9]{8,20}$/;
const MERCHANT_CODE = /^[A-Z][A-Z0-9]{2,7}$/;

/**
 * A Kenyan mobile number as E.164 digits ("254712345678"), or undefined. A prefix (`0`, `254` or
 * `+254`) is required, so a bare 9-digit reference code is never read as a phone number.
 */
function kenyanMobile(compact: string): string | undefined {
  if (!/^(?:\+?254|0)[17]\d{8}$/.test(compact)) return undefined;
  const phone = parsePhoneNumberFromString(
    compact.startsWith("254") ? `+${compact}` : compact,
    "KE"
  );
  if (!phone?.isValid() || phone.country !== "KE") return undefined;
  return `${phone.countryCallingCode}${phone.nationalNumber}`;
}

/**
 * Works out what a global search input is (spec X-03): a reference (Damm-checked), a phone
 * number, a provider receipt, a public id, a ledger entry, or merchant and client-reference text.
 * The BFF detects the same way; the portal does it first to refuse invalid references without a
 * request and to say what it searched.
 */
export function detectSearch(input: string): DetectedSearch {
  const text = input.trim();
  if (text.length < 2 || text.length > MAX_LENGTH) return { kinds: [] };
  const compact = text.replace(SEPARATORS, "");

  if (/^\+?\d+$/.test(compact)) {
    const phone = kenyanMobile(compact);
    const digits = compact.replace("+", "");
    const reference =
      !compact.startsWith("+") && digits.length >= 9 && digits.length <= 11 ? digits : undefined;
    const validReference = reference !== undefined && isDammValid(reference);
    const kinds: SearchKind[] = [];
    if (phone) kinds.push("PHONE");
    if (validReference) kinds.push("REFERENCE");
    if (kinds.length)
      return { kinds, ...(phone ? { phone } : {}), ...(validReference ? { reference } : {}) };
    if (reference) return { kinds: [], invalidReference: true };
    return { kinds: ["CLIENT_REFERENCE"], query: digits };
  }

  if (UUID.test(text)) return { kinds: ["PUBLIC_ID"], query: text.toLowerCase() };
  const entry = LEDGER_ENTRY.exec(compact);
  if (entry) return { kinds: ["LEDGER_ENTRY"], query: entry[1] };

  const upper = text.toUpperCase();
  if (RECEIPT.test(upper)) return { kinds: ["RECEIPT", "CLIENT_REFERENCE"], query: upper };
  if (/\s/.test(text)) return { kinds: ["MERCHANT"], query: text };
  if (MERCHANT_CODE.test(text)) return { kinds: ["MERCHANT", "CLIENT_REFERENCE"], query: text };
  if (text.length >= 3) return { kinds: ["CLIENT_REFERENCE", "MERCHANT"], query: text };
  return { kinds: ["MERCHANT"], query: text };
}

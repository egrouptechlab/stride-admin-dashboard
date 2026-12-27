import type { StatusLooks } from "@/lib/status";
import { formatDateTime } from "@/lib/time";

/*
 * payout-service's payout reads: the cross-merchant list and charge report (`GET /ops/payouts`,
 * `/ops/payouts/charges`), one payout (`/ops/payouts/{id}` and its attempts, charges and
 * callbacks), a merchant's accounts (`/ops/payouts/accounts`), and the ops worklist
 * (`GET /ops/payouts/unknown`). Fields are read
 * leniently: the service may add some, and the page shows what it sends. Mobile numbers are shown
 * whole (the user's decision, 2026-12-07, as Collections shows the payer's number); bank and other
 * account numbers are masked on the server before anything reaches the browser (rule 2). Times come
 * without a zone and are Nairobi time (`readPayoutTime`).
 */

/** One payout as the list and the record show it. Amounts are exact decimal strings. */
export interface PayoutRow {
  payoutId: string;
  status: string;
  merchantTransactionId: string | null;
  reference: string | null;
  merchantId: number | null;
  merchantTradingName: string | null;
  merchantCode: string | null;
  serviceCode: string | null;
  payoutAccountIdentifier: string | null;
  payoutAccountName: string | null;
  providerCode: string | null;
  providerName: string | null;
  /** The provider's own references: the request it accepted and, once paid, its receipt. */
  providerRequestId: string | null;
  providerTransactionId: string | null;
  destinationType: string | null;
  /** PAYOUT, REFUND or REVERSAL. */
  payoutType: string | null;
  /** The phone, till or paybill paid (whole), or a bank account (masked). */
  recipient: string | null;
  /** The account reference sent with a paybill payout (the bill it pays); null otherwise. */
  merchantBillRef: string | null;
  recipientName: string | null;
  amount: string | null;
  currency: string | null;
  customerCharges: string | null;
  merchantCharges: string | null;
  createdAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  updatedAt: string | null;
  resultDescription: string | null;
}

/** A Spring page as the list reads it (`number` is 1-based here). */
export interface PayoutPage<T> {
  records: T[];
  page: number;
  size: number;
  total: number;
}

/** One currency's sums over every payout matching the filters, as the service totals them. */
export interface MadeTotal {
  currency: string;
  amount: string;
  customerCharges: string | null;
  merchantCharges: string | null;
}

/** Payouts made: a page of paid payouts and, once the service sends them, its totals. */
export interface MadeReport {
  page: PayoutPage<PayoutRow>;
  /** Null until payout-service totals `/ops/payouts`: unknown, never zero. */
  totals: MadeTotal[] | null;
}

/** A sub-record (attempt, charge, callback, account): its fields as sent, masked. */
export type ServiceFields = Record<string, unknown>;

/** The statuses payout-service filters by; any other value makes it refuse the list. */
export const PAYOUT_STATUSES = ["PENDING", "SUBMITTED", "SUCCESS", "FAILED", "UNKNOWN"] as const;

/** Labels and tones; a status the service adds later still shows, in neutral. */
export const PAYOUT_STATUS_LOOKS: StatusLooks = {
  PENDING: { label: "Pending", tone: "warning" },
  SUBMITTED: { label: "Submitted", tone: "info" },
  PROCESSING: { label: "Processing", tone: "info" },
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  UNKNOWN: { label: "Outcome unknown", tone: "danger" },
  REVERSED: { label: "Reversed", tone: "neutral" },
  REJECTED: { label: "Rejected", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  AWAITING_APPROVAL: { label: "Awaiting approval", tone: "warning" },
};

/** payout-service's destination types (`payout_request.destination_type`). */
export const DESTINATION_TYPES = [
  "MOBILE_MONEY",
  "PESALINK_PHONE",
  "BANK_ACCOUNT",
  "TILL",
  "PAYBILL",
] as const;
export const DESTINATION_LABELS: Record<string, string> = {
  MOBILE_MONEY: "Mobile money",
  PESALINK_PHONE: "PesaLink (phone)",
  BANK_ACCOUNT: "Bank account",
  TILL: "Till",
  PAYBILL: "Paybill",
};

export const PAYOUT_TYPES = ["PAYOUT", "REFUND", "REVERSAL"] as const;
export const PAYOUT_TYPE_LABELS: Record<string, string> = {
  PAYOUT: "Payout",
  REFUND: "Refund",
  REVERSAL: "Reversal",
};

/** The list's filters, as the URL carries them. Days are EAT `YYYY-MM-DD`. */
export interface PayoutQuery {
  status: string;
  destinationType: string;
  payoutType: string;
  merchantId: string;
  payoutAccountIdentifier: string;
  /** The merchant's own reference (the service's `merchantTransactionReference`). */
  merchantTransactionId: string;
  fromDay: string;
  toDay: string;
  page: number;
  size: number;
}

export const PAYOUT_PAGE_SIZE = 10;

export const defaultPayoutQuery = (): PayoutQuery => ({
  status: "",
  destinationType: "",
  payoutType: "",
  merchantId: "",
  payoutAccountIdentifier: "",
  merchantTransactionId: "",
  fromDay: "",
  toDay: "",
  page: 1,
  size: PAYOUT_PAGE_SIZE,
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SIZES = [10, 15, 25, 30, 50, 100];
const MERCHANT_ID = /^\d{1,18}$/;
type SearchParams = Record<string, string | string[] | undefined>;

/** A reader for one page's search params: a value that fails its pattern reads as "". */
function paramReader(params: SearchParams) {
  const text = (key: string, pattern: RegExp) => {
    const raw = params[key];
    const value = ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim();
    return pattern.test(value) ? value : "";
  };
  const oneOf = (key: string, values: readonly string[]) => {
    const value = text(key, /^[A-Z_]{1,40}$/);
    return values.includes(value) ? value : "";
  };
  const paging = (fallbackSize: number) => {
    const page = Number(text("page", /^\d{1,6}$/));
    const size = Number(text("size", /^\d{1,3}$/));
    return { page: page >= 1 ? page : 1, size: SIZES.includes(size) ? size : fallbackSize };
  };
  return { text, oneOf, paging };
}

/** A page's URL for a query; defaults are left out. */
function hrefFor<Q extends object>(path: string, query: Q, defaults: Q): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== "" && value !== defaults[key as keyof Q]) params.set(key, String(value));
  const text = params.toString();
  return `${path}${text ? `?${text}` : ""}`;
}

/** The query from a page's search params; anything malformed falls back to its default. */
export function readPayoutQuery(params: SearchParams): PayoutQuery {
  const { text, oneOf, paging } = paramReader(params);
  return {
    status: oneOf("status", PAYOUT_STATUSES),
    destinationType: text("destinationType", /^[A-Z_]{1,40}$/),
    payoutType: oneOf("payoutType", PAYOUT_TYPES),
    merchantId: text("merchantId", MERCHANT_ID),
    payoutAccountIdentifier: text("payoutAccountIdentifier", /^[A-Za-z0-9_-]{1,60}$/),
    merchantTransactionId: text("merchantTransactionId", /^[\w.:-]{1,100}$/),
    fromDay: text("fromDay", DAY),
    toDay: text("toDay", DAY),
    ...paging(PAYOUT_PAGE_SIZE),
  };
}

/** The list's URL for a query; defaults are left out. */
export const payoutListHref = (query: PayoutQuery) =>
  hrefFor("/payouts/list", query, defaultPayoutQuery());

/** Payouts made's URL: the same filters, status aside (every row there is paid). */
export const payoutsMadeHref = (query: PayoutQuery) =>
  hrefFor("/payouts/made", { ...query, status: "" }, defaultPayoutQuery());

// ── Charge report ───────────────────────────────────────────────────────────────────────────

export const PAID_BY = ["MERCHANT", "CUSTOMER"] as const;
export const PAID_BY_LABELS: Record<string, string> = {
  MERCHANT: "Merchant",
  CUSTOMER: "Customer",
};

/** One charge a payout carried, as the charge report sends it. Amounts are exact strings. */
export interface PayoutChargeRow {
  payoutPublicId: string;
  merchantTransactionReference: string | null;
  payoutStatus: string | null;
  merchantTradingName: string | null;
  merchantCode: string | null;
  serviceCode: string | null;
  chargeTypeCode: string | null;
  chargeTypeName: string | null;
  feePlanCode: string | null;
  feePlanName: string | null;
  paidBy: string | null;
  baseAmount: string | null;
  amount: string | null;
  payeeRef: string | null;
  ledgerAccountCode: string | null;
  currency: string | null;
  createdAt: string | null;
}

/** A currency's sum over every charge matching the filters, not just the page shown. */
export interface ChargeTotal {
  currency: string;
  amount: string;
}

export interface ChargeReport {
  page: PayoutPage<PayoutChargeRow>;
  totals: ChargeTotal[];
  /**
   * Each payer's totals, read with the same filters: null when that read failed, undefined when
   * the "Paid by" filter leaves the payer out. Absent until loaded.
   */
  byPayer?: Partial<Record<ChargePayer, ChargeTotal[] | null>>;
}

export type ChargePayer = (typeof PAID_BY)[number];

/** A choice in a filter: an id the service takes, and the name people know it by. */
export interface FilterOption {
  id: number;
  label: string;
}

/** The charge report's filters, as the URL carries them. Days are EAT `YYYY-MM-DD`. */
export interface ChargeQuery {
  merchantId: string;
  chargeTypeId: string;
  paidBy: string;
  payoutStatus: string;
  /** A whole payout UUID: the service refuses anything else. */
  payoutPublicId: string;
  fromDay: string;
  toDay: string;
  page: number;
  size: number;
}

export const CHARGE_PAGE_SIZE = 10;
export const PAYOUT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const defaultChargeQuery = (): ChargeQuery => ({
  merchantId: "",
  chargeTypeId: "",
  paidBy: "",
  payoutStatus: "",
  payoutPublicId: "",
  fromDay: "",
  toDay: "",
  page: 1,
  size: CHARGE_PAGE_SIZE,
});

export function readChargeQuery(params: SearchParams): ChargeQuery {
  const { text, oneOf, paging } = paramReader(params);
  return {
    merchantId: text("merchantId", MERCHANT_ID),
    chargeTypeId: text("chargeTypeId", MERCHANT_ID),
    paidBy: oneOf("paidBy", PAID_BY),
    payoutStatus: oneOf("payoutStatus", PAYOUT_STATUSES),
    payoutPublicId: text("payoutPublicId", PAYOUT_UUID),
    fromDay: text("fromDay", DAY),
    toDay: text("toDay", DAY),
    ...paging(CHARGE_PAGE_SIZE),
  };
}

export const chargeReportHref = (query: ChargeQuery) =>
  hrefFor("/payouts/charges", query, defaultChargeQuery());

// ── Times ───────────────────────────────────────────────────────────────────────────────────

/**
 * A payout-service time as a UTC instant. The service writes `LocalDateTime` in Nairobi time
 * (its TimeConfig zone) with no offset, so one without a zone is read at +03:00; a value that
 * carries its own zone is kept. Null for a value that can't be read.
 */
export function readPayoutTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const text = value.trim().replace(/(\.\d{3})\d+/, "$1");
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(text) ? text : `${text}+03:00`;
  const time = Date.parse(zoned);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** A payout-service time on screen, in EAT with its zone; a dash when there is none. */
export const showPayoutTime = (value: string | null | undefined) => {
  const instant = readPayoutTime(value);
  return instant ? formatDateTime(instant) : "—";
};

export const payoutHref = (payoutId: string) => `/payouts/list/${encodeURIComponent(payoutId)}`;

// ── Masking ─────────────────────────────────────────────────────────────────────────────────

/**
 * Field names that carry an account number, for the raw-payload debug views only: payout-service
 * itself now masks `destinationAccount` before it ever reaches the portal (see
 * `payouts/service/api.ts`'s `toRow`), so it is deliberately not matched here - masking it again
 * would double-mask an already-masked string. Phone and MSISDN fields are shown whole.
 */
const SENSITIVE = /recipientIdentifier|accountNumber/i;

const PHONE_DESTINATIONS = new Set(["MOBILE_MONEY", "PESALINK_PHONE"]);
// Public merchant shortcodes, not personal account numbers; Collections already shows a paybill's
// shortcode whole (paybillOf), so a payout paid to one is shown whole here too.
const SHORTCODE_DESTINATIONS = new Set(["PAYBILL", "TILL"]);

/** Whether a record's payee is a phone number (mobile money or PesaLink), shown whole. */
export const isMobileDestination = (type: unknown) =>
  PHONE_DESTINATIONS.has(String(type ?? "").toUpperCase());

/** Whether a record's payee is never masked: a phone, or a public paybill/till shortcode. */
export const isUnmaskedDestination = (type: unknown) => {
  const upper = String(type ?? "").toUpperCase();
  return PHONE_DESTINATIONS.has(upper) || SHORTCODE_DESTINATIONS.has(upper);
};

/** "2547•••••001": the first four and last three characters; shorter values all hidden. */
export function maskIdentifier(value: string): string {
  const text = value.trim();
  if (text.length <= 7) return "•".repeat(text.length);
  return `${text.slice(0, 4)}${"•".repeat(text.length - 7)}${text.slice(-3)}`;
}

/** A response with every account number masked, at any depth; a mobile or shortcode payee stays whole. */
export function maskSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map(maskSensitive) as T;
  if (!value || typeof value !== "object") return value;
  const unmasked = isUnmaskedDestination((value as Record<string, unknown>).destinationType);
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      !unmasked &&
      SENSITIVE.test(key) &&
      !/masked/i.test(key) &&
      (typeof item === "string" || typeof item === "number")
        ? maskIdentifier(String(item))
        : maskSensitive(item),
    ])
  ) as T;
}

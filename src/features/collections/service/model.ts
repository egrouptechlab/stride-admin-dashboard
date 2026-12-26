/*
 * Lookup reports: a read-only view of what collection-service's lookup endpoints return
 * (`GET /reports/payment-requests`, `GET /reports/received-payments` and their `/{publicId}` reads),
 * across every merchant. Shared by server and
 * client, so nothing here imports server code. Field names follow the service's own DTOs
 * (PaymentRequestSummaryDto, ReceivedPaymentSummaryDto): the Postman collection saves no example
 * responses.
 */
import { MONTHS_SHORT } from "@/lib/format";
import { formatMoney } from "@/lib/money";
import type { StatusLooks } from "@/lib/status";

/** Which lookup the page is reporting on. */
export type LookupSource = "requests" | "receipts";

export const SOURCE_LABELS: Record<LookupSource, string> = {
  requests: "Payment requests",
  receipts: "Received payments",
};

/** The four endpoints, as the health strip names them. */
export const LOOKUP_ENDPOINTS = [
  "GET /reports/payment-requests",
  "GET /reports/payment-requests/{publicId}",
  "GET /reports/received-payments",
  "GET /reports/received-payments/{publicId}",
] as const;
export type LookupEndpoint = (typeof LOOKUP_ENDPOINTS)[number];

export const LIST_ENDPOINT: Record<LookupSource, LookupEndpoint> = {
  requests: "GET /reports/payment-requests",
  receipts: "GET /reports/received-payments",
};
export const RECORD_ENDPOINT: Record<LookupSource, LookupEndpoint> = {
  requests: "GET /reports/payment-requests/{publicId}",
  receipts: "GET /reports/received-payments/{publicId}",
};

// The service's enums (PaymentRequestStatus, ReceivedPaymentStatus, PaymentRequestPushStatus,
// PaymentMode). A value not listed here still shows, as a neutral badge.

export const REQUEST_STATUSES = [
  "PENDING",
  "PROCESSING",
  "PAID",
  "PARTIALLY_PAID",
  "EXPIRED",
  "CANCELLED",
  "FAILED",
  "REVERSED",
] as const;

const RECEIPT_STATUSES = [
  "ALLOCATED",
  "SUSPENSE",
  "REVERSAL_PENDING",
  "REFUNDED",
  "REVERSED",
] as const;

export const PAYMENT_MODES = ["STK_PUSH", "USSD_PUSH"] as const;

export const STATUSES: Record<LookupSource, readonly string[]> = {
  requests: REQUEST_STATUSES,
  receipts: RECEIPT_STATUSES,
};

export const REQUEST_STATUS_LOOKS: StatusLooks = {
  PENDING: { label: "Pending", tone: "warning" },
  PROCESSING: { label: "Processing", tone: "info" },
  PAID: { label: "Paid", tone: "success" },
  PARTIALLY_PAID: { label: "Partially paid", tone: "warning" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  FAILED: { label: "Failed", tone: "danger" },
  REVERSED: { label: "Reversed", tone: "neutral" },
};

const RECEIPT_STATUS_LOOKS: StatusLooks = {
  ALLOCATED: { label: "Allocated", tone: "success" },
  SUSPENSE: { label: "In suspense", tone: "warning" },
  REVERSAL_PENDING: { label: "Reversal pending", tone: "info" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
  REVERSED: { label: "Reversed", tone: "danger" },
};

export const STATUS_LOOKS: Record<LookupSource, StatusLooks> = {
  requests: REQUEST_STATUS_LOOKS,
  receipts: RECEIPT_STATUS_LOOKS,
};

export const PUSH_STATUS_LOOKS: StatusLooks = {
  STARTED: { label: "Started", tone: "info" },
  SENT: { label: "Sent", tone: "info" },
  AWAITING_RECEIPT: { label: "Awaiting receipt", tone: "warning" },
  FAILED: { label: "Failed", tone: "danger" },
  RECONCILIATION_REQUIRED: { label: "Reconciliation required", tone: "danger" },
  SUCCEEDED: { label: "Succeeded", tone: "success" },
};

export const PAYMENT_MODE_LABELS: Record<string, string> = {
  STK_PUSH: "STK push",
  USSD_PUSH: "USSD push",
};

/**
 * How a status counts on the tiles and the chart. "failed" is what someone should look at;
 * "open" hasn't ended yet; "other" is everything else, including statuses the page doesn't know.
 */
export type Outcome = "success" | "failed" | "open" | "other";
export const OUTCOMES: readonly Outcome[] = ["success", "failed", "open", "other"];

const OUTCOME_OF: Record<LookupSource, Record<string, Outcome>> = {
  requests: {
    PAID: "success",
    FAILED: "failed",
    EXPIRED: "failed",
    CANCELLED: "failed",
    PENDING: "open",
    PROCESSING: "open",
    PARTIALLY_PAID: "open",
  },
  receipts: {
    ALLOCATED: "success",
    REVERSED: "failed",
    REFUNDED: "failed",
    SUSPENSE: "open",
    REVERSAL_PENDING: "open",
  },
};

export const OUTCOME_LABELS: Record<LookupSource, Record<Outcome, string>> = {
  requests: { success: "Paid", failed: "Failed", open: "In progress", other: "Other" },
  receipts: {
    success: "Allocated",
    failed: "Refunded or reversed",
    open: "In suspense",
    other: "Other",
  },
};

/** What each outcome holds, for the tiles' notes. */
export const OUTCOME_NOTES: Record<LookupSource, Record<Outcome, string>> = {
  requests: {
    success: "Status PAID",
    failed: "FAILED, EXPIRED or CANCELLED",
    open: "PENDING, PROCESSING or PARTIALLY_PAID",
    other: "REVERSED or unknown",
  },
  receipts: {
    success: "Status ALLOCATED",
    failed: "REFUNDED or REVERSED",
    open: "SUSPENSE or REVERSAL_PENDING",
    other: "Unknown statuses",
  },
};

export function outcomeOf(source: LookupSource, status: string): Outcome {
  return OUTCOME_OF[source][status] ?? "other";
}

// ── Rows ─────────────────────────────────────────────────────────────────────────────────

/** One payment request as `GET /charge` returns it. Amounts are exact decimal strings. */
export interface PaymentRequestRow {
  publicId: string;
  merchantTransactionReference: string | null;
  referenceCode: string | null;
  status: string;
  paymentMode: string | null;
  pushStatus: string | null;
  amount: string | null;
  customerCharges: string | null;
  customerAmount: string | null;
  resultDescription: string | null;
  /** The service's own sentence for the status, e.g. "Push sent to the payer; awaiting an outcome". */
  statusDescription: string | null;
  /** What the merchant said the payment was for, e.g. "Counter sale 88201". */
  description: string | null;
  createdAt: string | null;
  completedAt: string | null;
  /** The merchant the request is for: its trading name, code and the service it bills under. */
  merchantTradingName: string | null;
  merchantCode: string | null;
  serviceCode: string | null;
  /** Where the money is collected: the collection account, its shortcode and provider. */
  collectionAccountName: string | null;
  shortcode: string | null;
  providerName: string | null;
  currencyCode: string | null;
  /** The full number the request was sent to (back-office routes only). */
  payerMsisdn: string | null;
}

/**
 * One received payment (STK or C2B, any merchant, suspense included) as
 * `GET /reports/received-payments` returns it.
 */
export interface ReceiptRow {
  publicId: string;
  providerTransactionId: string | null;
  amount: string | null;
  totalCharges: string | null;
  netAmount: string | null;
  status: string;
  statusDescription: string | null;
  /** The provider's time for the payment. */
  receivedAt: string | null;
  /** When collection-service recorded it. */
  createdAt: string | null;
  allocatedAt: string | null;
  paymentRequestPublicId: string | null;
  referenceCode: string | null;
  allocationMethod: string | null;
  /**
   * The payer's full number: the one the provider sent when it is real, otherwise the matched
   * request's number (Safaricom C2B sends a hash). Null with neither.
   */
  payerMsisdn: string | null;
  /** "PROVIDER" or "PAYMENT_REQUEST": where `payerMsisdn` came from. */
  payerMsisdnSource: string | null;
  /**
   * The first name on the paybill's C2B confirmation for this transaction; Safaricom sends one for
   * STK payments too. Null until a confirmation arrives.
   */
  payerFirstName: string | null;
  /** The account reference the payer keyed in, as the merchant knows it; null when none. */
  merchantBillRef?: string | null;
  /** The matched payment request's own details; all null when no request matched. */
  paymentRequestReferenceCode: string | null;
  paymentRequestMerchantTransactionReference: string | null;
  paymentRequestStatus: string | null;
  paymentRequestAmount: string | null;
  paymentRequestCreatedAt: string | null;
  /** Null while the payment is in suspense: it has no merchant yet. */
  merchantTradingName: string | null;
  merchantCode: string | null;
  serviceCode: string | null;
  collectionAccountName: string | null;
  shortcode: string | null;
  providerName: string | null;
  currencyCode: string | null;
}

export type LookupRow =
  | { source: "requests"; row: PaymentRequestRow; raw: unknown }
  | { source: "receipts"; row: ReceiptRow; raw: unknown };

/**
 * Short names the portal shows for collection accounts, by the start of the service's name:
 * "Safaricom Paybill 4444222" reads "SafKE 4444222". The full name stays in the record's fields
 * and on hover, so nothing the service sent is hidden.
 */
const ACCOUNT_ALIASES: readonly [RegExp, string][] = [[/^Safaricom Paybill\b/i, "SafKE"]];

export function accountLabel(name: string | null): string | null {
  if (!name) return name;
  for (const [pattern, alias] of ACCOUNT_ALIASES)
    if (pattern.test(name)) return name.replace(pattern, alias);
  return name;
}

/**
 * A C2B receipt with no payer number: the provider sent a hashed number and no payment request
 * matched to fall back on. An STK receipt (allocated by its request) always has the request's number.
 */
export function payerNumberHidden(row: ReceiptRow): boolean {
  return !row.payerMsisdn && row.allocationMethod !== "PAYMENT_REQUEST";
}

/**
 * A C2B receipt's number taken from its matched request because the provider hid the real one:
 * it is who was asked to pay, not necessarily who paid, so the page says so.
 */
export function payerNumberFromRequest(row: ReceiptRow): boolean {
  return row.payerMsisdnSource === "PAYMENT_REQUEST" && row.allocationMethod !== "PAYMENT_REQUEST";
}

/** When a row happened: created for a request, received for a receipt. */
export function rowTime(item: LookupRow): string | null {
  return item.source === "requests" ? item.row.createdAt : item.row.receivedAt;
}

/** What went wrong, in the service's words. */
export function rowMessage(item: LookupRow): string | null {
  return item.source === "requests" ? item.row.resultDescription : item.row.statusDescription;
}

export interface ServicePage<T> {
  records: T[];
  pageNumber: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
}

// ── Query ────────────────────────────────────────────────────────────────────────────────

/**
 * A page's filters. Days are UTC days (`YYYY-MM-DD`), as the service filters them; empty means
 * any date (lists only: the lookup report always has a range).
 */
export interface LookupQuery {
  source: LookupSource;
  fromDay: string;
  toDay: string;
  status: string;
  paymentMode: string;
  shortcode: string;
  /** The paybill's `collection_account.id`; empty for any paybill. */
  collectionAccountId: string;
  msisdn: string;
  search: string;
  /** 1-based, as the pager shows it; the service's `page` is 0-based. */
  page: number;
  pageSize: number;
}

export const MAX_SERVICE_PAGE_SIZE = 100;

const pad = (value: number) => String(value).padStart(2, "0");
const utcDay = (date: Date) =>
  `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** The last seven UTC days, today included. */
export function defaultLookupQuery(now: Date = new Date()): LookupQuery {
  const from = new Date(now.getTime() - 6 * 86_400_000);
  return {
    source: "requests",
    fromDay: utcDay(from),
    toDay: utcDay(now),
    status: "",
    paymentMode: "",
    shortcode: "",
    collectionAccountId: "",
    msisdn: "",
    search: "",
    page: 1,
    pageSize: 10,
  };
}

/** What the search box was read as. */
export type SearchKind =
  "publicId" | "referenceCode" | "merchantTransactionReference" | "providerTransactionId";

export const SEARCH_LABELS: Record<SearchKind, string> = {
  publicId: "Public ID",
  referenceCode: "Reference code",
  merchantTransactionReference: "Merchant transaction reference",
  providerTransactionId: "Provider transaction ID",
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** The shape of a generated reference code (the Postman collection's own check). */
const REFERENCE_CODE = /^[1-9]\d{5,11}$/;

/**
 * Reads the search box: a UUID opens that record by public ID; otherwise the service's exact
 * filter for the source (reference code or merchant reference for requests, the provider's
 * transaction ID for receipts).
 */
export function detectSearch(
  source: LookupSource,
  text: string
): { kind: SearchKind; value: string } | null {
  const value = text.trim();
  if (!value) return null;
  if (UUID.test(value)) return { kind: "publicId", value };
  if (source === "receipts") return { kind: "providerTransactionId", value };
  return REFERENCE_CODE.test(value)
    ? { kind: "referenceCode", value }
    : { kind: "merchantTransactionReference", value };
}

/**
 * The service's query parameters for a list call. The two endpoints name their date filters
 * differently, and `paymentMode` exists only on payment requests. Empty filters are left out.
 */
export function toServiceParams(
  query: Pick<
    LookupQuery,
    | "source"
    | "fromDay"
    | "toDay"
    | "status"
    | "paymentMode"
    | "shortcode"
    | "collectionAccountId"
    | "msisdn"
  >,
  extra: { search?: { kind: SearchKind; value: string } | null; page: number; size: number }
): Record<string, string> {
  const requests = query.source === "requests";
  const params: Record<string, string> = {};
  if (query.fromDay) params[requests ? "createdFrom" : "receivedFrom"] = query.fromDay;
  if (query.toDay) params[requests ? "createdTo" : "receivedTo"] = query.toDay;
  if (query.status) params.status = query.status;
  if (requests && query.paymentMode) params.paymentMode = query.paymentMode;
  if (query.shortcode.trim()) params.shortcode = query.shortcode.trim();
  if (query.collectionAccountId) params.collectionAccountId = query.collectionAccountId;
  if (query.msisdn.trim()) params.msisdn = query.msisdn.trim();
  if (extra.search && extra.search.kind !== "publicId")
    params[extra.search.kind] = extra.search.value;
  params.page = String(extra.page);
  params.size = String(Math.min(Math.max(extra.size, 1), MAX_SERVICE_PAGE_SIZE));
  return params;
}

// ── Report ───────────────────────────────────────────────────────────────────────────────

/** One endpoint's answer for the health strip. */
export interface EndpointHealth {
  endpoint: LookupEndpoint;
  /** HTTP status, or null when no answer came (network error, timeout). */
  status: number | null;
  ok: boolean;
  durationMs: number;
  /** When the answer came, ISO UTC. */
  at: string;
}

/** A failed call, with what the service said. */
export interface ServiceError {
  /** e.g. "GET /charge" or "GET /config/fee-plans". */
  endpoint: string;
  status: number | null;
  /** Plain words, ending with the service's error code when it sent one. */
  message: string;
  /** The response body exactly as received (pretty-printed when it is JSON). */
  body: string | null;
}

export type Section<T> = { ok: true; data: T } | { ok: false; error: ServiceError };

export interface LookupSummary {
  total: number;
  counts: Record<Outcome, number>;
  /** Every status the service counted, known statuses first, with its exact total. */
  byStatus: { status: string; count: number }[];
  /** Payment requests only: per payment mode. */
  byMode: { mode: string; count: number }[] | null;
  /** Failed ÷ (successful + failed), in basis points; null with nothing ended. */
  failureRateBps: number | null;
  ended: number;
}

export interface TimeBucket {
  key: string;
  label: string;
  success: number;
  failed: number;
  open: number;
  other: number;
}

/** One page of the Payment requests or Received payments list. */
export interface LookupPage {
  rows: LookupRow[];
  total: number;
  search: SearchKind | null;
}

/**
 * Tile figures from exact per-status counts. `total` is the service's own count for the range;
 * anything it holds beyond the listed statuses counts as "other".
 */
export function summarise(
  source: LookupSource,
  total: number,
  statusCounts: Readonly<Record<string, number>>,
  byMode: { mode: string; count: number }[] | null = null
): LookupSummary {
  const counts: Record<Outcome, number> = { success: 0, failed: 0, open: 0, other: 0 };
  let listed = 0;
  for (const [status, count] of Object.entries(statusCounts)) {
    counts[outcomeOf(source, status)] += count;
    listed += count;
  }
  counts.other += Math.max(total - listed, 0);
  const ended = counts.success + counts.failed;
  return {
    total,
    counts,
    byStatus: Object.entries(statusCounts).map(([status, count]) => ({ status, count })),
    byMode,
    ended,
    failureRateBps: ended ? Math.round((counts.failed * 10_000) / ended) : null,
  };
}

/** "12.5%" from basis points. */
export function formatRate(bps: number | null): string {
  if (bps === null) return "—";
  return `${(bps / 100).toFixed(1)}%`;
}

const counter = new Intl.NumberFormat("en-GB");
export const formatCount = (value: number) => counter.format(value);

/**
 * An amount with thousands separators and no currency: the lookup rows don't say which currency
 * they are in, and the page doesn't guess.
 */
export function formatAmount(value: string | null): string {
  if (value === null) return "—";
  return formatMoney(value, "").replace(/^(−?) /, "$1");
}

/**
 * The service sends `LocalDateTime` with no zone; its date filters treat them as UTC, so they are
 * read as UTC here. A value that already carries an offset is kept as it is.
 */
export function readServiceTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const zoned = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`;
  const time = Date.parse(zoned);
  return Number.isNaN(time) ? null : new Date(time).toISOString();
}

/** Whole UTC days from `fromDay` to `toDay`, inclusive. */
export function daySpan(fromDay: string, toDay: string): number {
  return (
    Math.round((Date.parse(`${toDay}T00:00:00Z`) - Date.parse(`${fromDay}T00:00:00Z`)) / 864e5) + 1
  );
}

/**
 * Counts per bucket and outcome: hours (UTC) for a one-day range, days (UTC) otherwise. Every
 * bucket in the range is present, empty ones as zero; rows outside the range are left out.
 */
export function timeBuckets(
  source: LookupSource,
  range: { fromDay: string; toDay: string },
  rows: readonly { at: string | null; status: string }[]
): { unit: "hour" | "day"; buckets: TimeBucket[] } {
  const start = Date.parse(`${range.fromDay}T00:00:00Z`);
  const days = daySpan(range.fromDay, range.toDay);
  const unit = days <= 1 ? "hour" : "day";
  const step = unit === "hour" ? 3_600_000 : 86_400_000;
  const count = unit === "hour" ? 24 : days;
  const buckets: TimeBucket[] = Array.from({ length: count }, (_, index) => {
    const at = new Date(start + index * step);
    return {
      key: at.toISOString(),
      label:
        unit === "hour"
          ? `${pad(at.getUTCHours())}:00`
          : `${pad(at.getUTCDate())} ${MONTHS_SHORT[at.getUTCMonth()]}`,
      success: 0,
      failed: 0,
      open: 0,
      other: 0,
    };
  });
  for (const row of rows) {
    if (!row.at) continue;
    const index = Math.floor((Date.parse(row.at) - start) / step);
    if (index < 0 || index >= count) continue;
    buckets[index][outcomeOf(source, row.status)] += 1;
  }
  return { unit, buckets };
}

/** A paybill a list can be narrowed to. */
export interface PaybillOption {
  id: number;
  shortcode: string;
  name: string;
  providerName: string | null;
}

/** A list's opening filters: any date, newest first. */
export function defaultListQuery(source: LookupSource): LookupQuery {
  return { ...defaultLookupQuery(), source, fromDay: "", toDay: "" };
}

// ── Fee plans (/config/fee-plans) ────────────────────────────────────────────────────────

/** A fee plan as collection-service's FeePlanDto, with its currency code looked up. */
export interface FeePlan {
  id: number;
  code: string;
  name: string;
  currencyId: number | null;
  /** From `/config/currencies`; null when the plan's currency isn't listed. */
  currencyCode: string | null;
  status: string;
  statusDescription: string | null;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

/** One band of a plan, as FeePlanTierDto. Amounts and rates are exact decimal strings. */
export interface FeePlanTier {
  id: number;
  feePlanId: number;
  feeType: string;
  minAmount: string | null;
  maxAmount: string | null;
  fixedFee: string | null;
  feePercent: string | null;
  minFee: string | null;
  maxFee: string | null;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

export const FEE_PLAN_STATUS_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  INACTIVE: { label: "Inactive", tone: "neutral" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
  DELETED: { label: "Deleted", tone: "neutral" },
};

export const FEE_TYPE_LABELS: Record<string, string> = {
  FLAT_BANDS: "Flat fee per band",
  PERCENT: "Percentage",
};

/** "1.5%" from the service's exact percent string; "—" without one. */
export function formatPercent(value: string | null): string {
  if (value === null) return "—";
  const trimmed = value.includes(".") ? value.replace(/\.?0+$/, "") : value;
  return `${trimmed}%`;
}

// ── Configuration (read-only) ────────────────────────────────────────────────────────────

/** A charge type: what a fee is for, which ledger account it books to, and how it's worked. */
export interface ChargeType {
  id: number;
  code: string;
  name: string | null;
  category: string | null;
  ledgerAccountCode: string | null;
  calculationBase: string | null;
  baseChargeTypeId: number | null;
  mandatory: boolean;
  sortOrder: number | null;
  status: string;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
  /** payout-service only: the plan and payer a new charge of this type starts with. */
  defaultFeePlanId?: number | null;
  defaultPaidBy?: string | null;
}

export interface Country {
  id: number;
  countryCode: string;
  alpha3Code: string | null;
  name: string | null;
  dialCode: string | null;
  enabled: boolean;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

export interface Currency {
  id: number;
  currencyCode: string;
  name: string | null;
  deleted: boolean;
  /** When collection-service created and last changed the row (UTC); null if not sent. */
  createdAt?: string | null;
  updatedAt?: string | null;
}

export const CHARGE_TYPE_STATUS_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  INACTIVE: { label: "Inactive", tone: "neutral" },
};

// ── Service-charge report (/reports/payment-request-charges) ─────────────────────────────

/** One fee priced on a payment request when it was created. Amounts are exact decimal strings. */
export interface ChargeReportRow {
  paymentRequestPublicId: string;
  merchantTransactionReference: string | null;
  /** The request's status: PAID means the fee was on a request that was paid. */
  requestStatus: string;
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
  currencyCode: string | null;
  createdAt: string | null;
}

/** The charge amount summed in one currency over every row matching the filters. */
export interface ChargeTotal {
  currencyCode: string;
  totalAmount: string | null;
}

export type ChargePayer = "CUSTOMER" | "MERCHANT";

export interface ChargeReportPage extends ServicePage<ChargeReportRow> {
  totals: ChargeTotal[];
  /**
   * The totals for each payer over every row matching the other filters. A payer's entry is null
   * when its read failed, and absent when the "Paid by" filter leaves it out.
   */
  byPayer?: Partial<Record<ChargePayer, ChargeTotal[] | null>>;
}

/** The charge report's filters. Days are UTC days, compared against the charge's `createdAt`. */
export interface ChargeReportQuery {
  fromDay: string;
  toDay: string;
  merchantId: string;
  chargeTypeId: string;
  paidBy: "" | ChargePayer;
  requestStatus: string;
  /** 1-based, as the pager shows it. */
  page: number;
  pageSize: number;
}

export const CHARGE_PAYERS: readonly ChargePayer[] = ["MERCHANT", "CUSTOMER"];

export const PAID_BY_LABELS: Record<string, string> = {
  CUSTOMER: "Customer",
  MERCHANT: "Merchant",
};

/** The last 30 UTC days, today included, charges on any request. */
export function defaultChargeReportQuery(now: Date = new Date()): ChargeReportQuery {
  const from = new Date(now.getTime() - 29 * 86_400_000);
  return {
    fromDay: utcDay(from),
    toDay: utcDay(now),
    merchantId: "",
    chargeTypeId: "",
    paidBy: "",
    requestStatus: "",
    page: 1,
    pageSize: 10,
  };
}

/** The service's query parameters for the charge report. Empty filters are left out. */
export function toChargeReportParams(query: ChargeReportQuery): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.fromDay) params.createdFrom = query.fromDay;
  if (query.toDay) params.createdTo = query.toDay;
  if (query.merchantId) params.merchantId = query.merchantId;
  if (query.chargeTypeId) params.chargeTypeId = query.chargeTypeId;
  if (query.paidBy) params.paidBy = query.paidBy;
  if (query.requestStatus) params.requestStatus = query.requestStatus;
  params.page = String(query.page - 1);
  params.size = String(Math.min(Math.max(query.pageSize, 1), MAX_SERVICE_PAGE_SIZE));
  return params;
}

/** A merchant the charge report can be narrowed to. */
export interface MerchantOption {
  id: number;
  label: string;
}

// ── Paybill messages (COL-03) ───────────────────────────────────────────────────────────────

/** A raw provider paybill message, read-only, from `GET /reports/messages`. */
export interface MessageRow {
  id: number;
  collectionAccountId: number;
  shortcode: string;
  paybillName: string | null;
  stage: string;
  providerTransactionId: string;
  amount: string | null;
  billRef: string | null;
  payerMsisdn: string | null;
  payerFirstName: string | null;
  providerTime: string | null;
  decision: string;
  reasonCode: string | null;
  createdAt: string;
}

export type MessagePage = ServicePage<MessageRow>;

export const MESSAGE_STAGES = ["VALIDATION", "CONFIRMATION"] as const;
export const MESSAGE_DECISIONS = ["ACCEPTED", "SUSPENSE"] as const;

export const MESSAGE_DECISION_LOOKS: StatusLooks = {
  ACCEPTED: { label: "Accepted", tone: "success" },
  SUSPENSE: { label: "Suspense", tone: "warning" },
};

export interface MessageQuery {
  fromDay: string;
  toDay: string;
  collectionAccountId: string;
  stage: string;
  decision: string;
  reasonCode: string;
  search: string;
  /** 1-based, as the pager shows it. */
  page: number;
  pageSize: number;
}

/** The last 7 UTC days, today included. */
export function defaultMessageQuery(now: Date = new Date()): MessageQuery {
  const from = new Date(now.getTime() - 6 * 86_400_000);
  return {
    fromDay: utcDay(from),
    toDay: utcDay(now),
    collectionAccountId: "",
    stage: "",
    decision: "",
    reasonCode: "",
    search: "",
    page: 1,
    pageSize: 25,
  };
}

/** The service's query parameters for the message report. Empty filters are left out. */
export function toMessageParams(query: MessageQuery): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.fromDay) params.from = query.fromDay;
  if (query.toDay) params.to = query.toDay;
  if (query.collectionAccountId) params.collectionAccountId = query.collectionAccountId;
  if (query.stage) params.stage = query.stage;
  if (query.decision) params.decision = query.decision;
  if (query.reasonCode) params.reasonCode = query.reasonCode;
  if (query.search.trim()) params.search = query.search.trim();
  params.page = String(query.page - 1);
  params.size = String(Math.min(Math.max(query.pageSize, 1), MAX_SERVICE_PAGE_SIZE));
  return params;
}

// ── Merchant webhooks (COL-05) ──────────────────────────────────────────────────────────────

/** A merchant webhook delivery, read-only, from `GET /reports/webhooks`. */
export interface WebhookRow {
  id: number;
  merchantId: number;
  merchantTradingName: string | null;
  eventType: string;
  idempotencyKey: string;
  paymentRequestId: number | null;
  receivedPaymentId: number | null;
  status: string;
  statusDescription: string | null;
  nextAttemptAt: string | null;
  attemptCount: number;
  createdAt: string;
  updatedAt: string;
}

export type WebhookPage = ServicePage<WebhookRow>;

/** One delivery attempt, oldest first. */
export interface WebhookAttempt {
  attemptNo: number;
  httpStatus: number | null;
  responseMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

/** A webhook's full detail, from `GET /reports/webhooks/:id`: its row, payload and attempts. */
export interface WebhookDetail {
  row: WebhookRow;
  payload: string;
  attempts: WebhookAttempt[];
}

export const WEBHOOK_STATUSES = ["PENDING", "FAILED", "DEAD", "DELIVERED"] as const;

export const WEBHOOK_STATUS_LOOKS: StatusLooks = {
  PENDING: { label: "Pending", tone: "warning" },
  DELIVERED: { label: "Delivered", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  DEAD: { label: "Dead", tone: "danger" },
};

export const WEBHOOK_EVENTS = [
  "PAYMENT_SUCCESS",
  "PAYMENT_FAILED",
  "PAYMENT_EXPIRED",
  "SUSPENSE_ALLOCATED",
  "REFERENCE_EXPIRED",
  "REFUND_SUCCESS",
  "REFUND_FAILED",
] as const;

/** A webhook can be resent once it's FAILED or DEAD. */
export const RESENDABLE_WEBHOOK_STATUSES = ["FAILED", "DEAD"] as const;

export interface WebhookQuery {
  fromDay: string;
  toDay: string;
  merchantId: string;
  status: string;
  eventType: string;
  search: string;
  /** 1-based, as the pager shows it. */
  page: number;
  pageSize: number;
}

/** The last 7 UTC days, today included, every status. */
export function defaultWebhookQuery(now: Date = new Date()): WebhookQuery {
  const from = new Date(now.getTime() - 6 * 86_400_000);
  return {
    fromDay: utcDay(from),
    toDay: utcDay(now),
    merchantId: "",
    status: "",
    eventType: "",
    search: "",
    page: 1,
    pageSize: 25,
  };
}

/** The service's query parameters for the webhook report. Empty filters are left out. */
export function toWebhookParams(query: WebhookQuery): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.fromDay) params.from = query.fromDay;
  if (query.toDay) params.to = query.toDay;
  if (query.merchantId) params.merchantId = query.merchantId;
  if (query.status) params.status = query.status;
  if (query.eventType) params.eventType = query.eventType;
  if (query.search.trim()) params.search = query.search.trim();
  params.page = String(query.page - 1);
  params.size = String(Math.min(Math.max(query.pageSize, 1), MAX_SERVICE_PAGE_SIZE));
  return params;
}

// ── Suspense cases (COL-04) ──────────────────────────────────────────────────────────────

export const SUSPENSE_CASE_STATUSES = [
  "OPEN",
  "PENDING_APPROVAL",
  "REVERSAL_PENDING",
  "CLOSED",
] as const;

export const SUSPENSE_CASE_STATUS_LOOKS: StatusLooks = {
  OPEN: { label: "Open", tone: "neutral" },
  PENDING_APPROVAL: { label: "Pending approval", tone: "warning" },
  REVERSAL_PENDING: { label: "Reversal pending", tone: "warning" },
  CLOSED: { label: "Closed", tone: "success" },
};

export const SUSPENSE_ACTIONS = ["ALLOCATE_TO_REQUEST", "ALLOCATE_TO_SERVICE", "REVERSE"] as const;

export const SUSPENSE_ACTION_LABELS: Record<string, string> = {
  ALLOCATE_TO_REQUEST: "Allocate to a payment request",
  ALLOCATE_TO_SERVICE: "Allocate to a merchant service",
  REVERSE: "Reverse to the payer",
};

/** A suspense case with the receipt it concerns: the checker's queue, from `GET /reports/suspense-cases`. */
export interface SuspenseCaseRow {
  caseId: number;
  receiptPublicId: string;
  providerTransactionId: string;
  amount: string | null;
  shortcode: string;
  receivedAt: string;
  reasonCode: string;
  status: string;
  statusDescription: string | null;
  proposalNote: string | null;
  proposedAction: string | null;
  proposedPaymentRequestId: number | null;
  proposedMerchantServiceId: number | null;
  proposedBy: number | null;
  proposedAt: string | null;
  resolution: string | null;
  resolvedBy: number | null;
  resolvedAt: string | null;
  reversalPayoutReference: string | null;
  createdAt: string;
  paybillName: string | null;
  proposedPaymentRequestPublicId: string | null;
  proposedMerchantTransactionReference: string | null;
  proposedServiceCode: string | null;
  proposedMerchantTradingName: string | null;
  proposedMerchantCode: string | null;
}

export type SuspenseCasePage = ServicePage<SuspenseCaseRow>;

/** What propose, approve and reject answer: the case alone, no receipt detail. */
export interface SuspenseCaseResult {
  caseId: number;
  reasonCode: string;
  status: string;
  statusDescription: string | null;
  proposalNote: string | null;
  proposedAction: string | null;
  proposedBy: number | null;
  proposedAt: string | null;
  resolution: string | null;
  resolvedBy: number | null;
  resolvedAt: string | null;
}

export interface SuspenseCaseQuery {
  status: string;
  proposedBy: string;
  /** 1-based, as the pager shows it. */
  page: number;
  pageSize: number;
}

/** The checker's queue: proposals waiting on a different person to approve or reject. */
export function defaultSuspenseCaseQuery(): SuspenseCaseQuery {
  return { status: "PENDING_APPROVAL", proposedBy: "", page: 1, pageSize: 25 };
}

/** The service's query parameters for the suspense case report. Empty filters are left out. */
export function toSuspenseCaseParams(query: SuspenseCaseQuery): Record<string, string> {
  const params: Record<string, string> = {};
  if (query.status) params.status = query.status;
  if (query.proposedBy) params.proposedBy = query.proposedBy;
  params.page = String(query.page - 1);
  params.size = String(Math.min(Math.max(query.pageSize, 1), MAX_SERVICE_PAGE_SIZE));
  return params;
}

/**
 * A maker's proposed resolution for a suspense receipt. `paymentRequestId` applies for
 * ALLOCATE_TO_REQUEST, `merchantServiceId` for ALLOCATE_TO_SERVICE; neither for REVERSE.
 */
export interface SuspenseProposalInput {
  action: (typeof SUSPENSE_ACTIONS)[number];
  paymentRequestId?: number;
  merchantServiceId?: number;
  note?: string;
}

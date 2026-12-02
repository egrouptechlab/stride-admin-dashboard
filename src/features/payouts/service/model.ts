import type { StatusLooks } from "@/lib/status";

/*
 * payout-service's payout reads (`GET /payout`, `/payout/{id}` and its attempts, charges and
 * callbacks, `/payout/accounts`) and the ops worklist (`GET /ops/payouts/unknown`). Fields are
 * read leniently: the service may add some, and the page shows what it sends. Phone and account
 * numbers are masked on the server before anything reaches the browser (rule 2).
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
  providerName: string | null;
  destinationType: string | null;
  /** The phone, till, paybill or bank account paid, masked. */
  recipient: string | null;
  /** The account reference sent with a paybill payout (the bill it pays); null otherwise. */
  merchantBillRef: string | null;
  recipientName: string | null;
  amount: string | null;
  currency: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  resultDescription: string | null;
}

/** A Spring page as the list reads it (`number` is 1-based here). */
export interface PayoutPage<T> {
  records: T[];
  page: number;
  size: number;
  total: number;
}

/** A sub-record (attempt, charge, callback, account): its fields as sent, masked. */
export type ServiceFields = Record<string, unknown>;

export const PAYOUT_STATUSES = [
  "PENDING",
  "SUBMITTED",
  "SUCCESS",
  "FAILED",
  "UNKNOWN",
  "REVERSED",
] as const;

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

export const DESTINATION_TYPES = ["MOBILE", "TILL", "PAYBILL", "BANK"] as const;
export const DESTINATION_LABELS: Record<string, string> = {
  MOBILE: "Mobile money",
  TILL: "Till",
  PAYBILL: "Paybill",
  BANK: "Bank account",
};

/** The list's filters, as the URL carries them. Days are `YYYY-MM-DD`. */
export interface PayoutQuery {
  status: string;
  destinationType: string;
  serviceCode: string;
  payoutAccountIdentifier: string;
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
  serviceCode: "",
  payoutAccountIdentifier: "",
  merchantTransactionId: "",
  fromDay: "",
  toDay: "",
  page: 1,
  size: PAYOUT_PAGE_SIZE,
});

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const SIZES = [10, 15, 25, 30, 50, 100];

/** The query from a page's search params; anything malformed falls back to its default. */
export function readPayoutQuery(
  params: Record<string, string | string[] | undefined>
): PayoutQuery {
  const text = (key: string, pattern: RegExp) => {
    const raw = params[key];
    const value = ((Array.isArray(raw) ? raw[0] : raw) ?? "").trim();
    return pattern.test(value) ? value : "";
  };
  const page = Number(text("page", /^\d{1,6}$/));
  const size = Number(text("size", /^\d{1,3}$/));
  return {
    status: text("status", /^[A-Z_]{1,40}$/),
    destinationType: text("destinationType", /^[A-Z_]{1,40}$/),
    serviceCode: text("serviceCode", /^[A-Za-z0-9_-]{1,60}$/),
    payoutAccountIdentifier: text("payoutAccountIdentifier", /^[A-Za-z0-9_-]{1,60}$/),
    merchantTransactionId: text("merchantTransactionId", /^[\w.:-]{1,100}$/),
    fromDay: text("fromDay", DAY),
    toDay: text("toDay", DAY),
    page: page >= 1 ? page : 1,
    size: SIZES.includes(size) ? size : PAYOUT_PAGE_SIZE,
  };
}

/** The list's URL for a query; defaults are left out. */
export function payoutListHref(query: PayoutQuery): string {
  const params = new URLSearchParams();
  const defaults = defaultPayoutQuery();
  for (const [key, value] of Object.entries(query))
    if (value !== "" && value !== defaults[key as keyof PayoutQuery])
      params.set(key, String(value));
  const text = params.toString();
  return `/payouts/list${text ? `?${text}` : ""}`;
}

export const payoutHref = (payoutId: string) => `/payouts/list/${encodeURIComponent(payoutId)}`;

// ── Masking ─────────────────────────────────────────────────────────────────────────────────

/** Field names that carry a phone or account number. */
const SENSITIVE = /phone|msisdn|recipientIdentifier|accountNumber|destinationAccount/i;

/** "2547•••••001": the first four and last three characters; shorter values all hidden. */
export function maskIdentifier(value: string): string {
  const text = value.trim();
  if (text.length <= 7) return "•".repeat(text.length);
  return `${text.slice(0, 4)}${"•".repeat(text.length - 7)}${text.slice(-3)}`;
}

/** A response with every phone and account number masked, at any depth. */
export function maskSensitive<T>(value: T): T {
  if (Array.isArray(value)) return value.map(maskSensitive) as T;
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      SENSITIVE.test(key) &&
      !/masked/i.test(key) &&
      (typeof item === "string" || typeof item === "number")
        ? maskIdentifier(String(item))
        : maskSensitive(item),
    ])
  ) as T;
}

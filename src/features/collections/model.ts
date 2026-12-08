/** View models for collections (spec COL-01, COL-02), shared by server and client. */
import type { MoneyCount } from "@/lib/dashboard-series";
import type { MoneySum } from "@/lib/money-cards";
import type { SortState } from "@/components/data-table/sorting";
import type { StatusLooks } from "@/lib/status";

export interface PaybillRef {
  id: number;
  shortcode: string;
  name: string;
}

export interface Paybill extends PaybillRef {
  accountType: string;
  providerName: string;
  currency: string;
  status: string;
}

export interface CollectionOptions {
  paybills: Paybill[];
  /** Merchants with a collection service, by name. */
  merchants: { id: number; name: string }[];
}

/** The merchant and service a record belongs to; all null while unallocated. */
export interface MerchantLink {
  merchantId: number | null;
  merchantName: string | null;
  serviceCode: string | null;
}

export interface RequestSummary extends MerchantLink {
  publicId: string;
  merchantTransactionId: string;
  referenceCode: string | null;
  /** The full number, E.164 digits: shown on payment requests (decided 2026-11-12). */
  payerNumber: string;
  payerMasked: string;
  /** Whole-unit decimal strings, exactly as sent (spec rule 5). */
  amount: string;
  feeAmount: string;
  /** The fee's split, as the collection service sends it; never worked out here. */
  providerCharge: string;
  pspCommission: string;
  feePaidByCustomer: boolean;
  customerAmount: string;
  currency: string;
  paymentMode: string;
  paybill: PaybillRef;
  provider: { code: string; name: string };
  status: string;
  statusDescription: string | null;
  expiresAt: string | null;
  createdAt: string;
}

export interface AttemptEvent {
  fromStatus: string | null;
  toStatus: string;
  source: string;
  resultCode: string | null;
  detail: Record<string, unknown> | null;
  actor: string | null;
  at: string;
}

export interface PushAttempt {
  attemptNo: number;
  amount: string;
  providerRequestId: string | null;
  resultCode: string | null;
  sentAt: string | null;
  nextStatusCheckAt: string | null;
  status: string;
  statusDescription: string | null;
  events: AttemptEvent[];
}

export interface WebhookSummary {
  id: number;
  eventType: string;
  status: string;
  statusDescription: string | null;
  nextAttemptAt: string | null;
  attemptCount: number;
  createdAt: string;
}

/** A linked record, with its status beside it (design system → Cross-links). */
export interface RequestLink {
  publicId: string;
  merchantTransactionId: string;
  status: string;
}

export interface PaymentLink {
  publicId: string;
  receipt: string;
  amount: string;
  status: string;
  receivedAt?: string;
}

export interface Reference extends MerchantLink {
  id: number;
  code: string;
  paybill: PaybillRef;
  merchantBillRef: string | null;
  amountRule: string;
  expectedAmount: string | null;
  currency: string;
  singleUse: boolean;
  status: string;
  statusDescription: string | null;
  expiresAt: string | null;
  consumedAt: string | null;
  createdAt: string;
}

export interface ReferenceDetail extends Reference {
  request: RequestLink | null;
  payments: PaymentLink[];
}

export interface RequestDetail extends RequestSummary {
  description: string | null;
  fallbackMessageRef: string | null;
  requestedBy: { type: string; name: string };
  reference: Reference | null;
  attempts: PushAttempt[];
  receivedPayment: PaymentLink | null;
  webhooks: WebhookSummary[];
}

export interface PaymentSummary extends MerchantLink {
  publicId: string;
  receipt: string;
  paybill: PaybillRef;
  /** The payment request it answers (push, or paid with the request's fallback reference). */
  request: { publicId: string; merchantTransactionId: string; status?: string } | null;
  referenceCode: string | null;
  /** `PUSH` (an STK push) or `C2B` (paid on the paybill). */
  source: string;
  allocationMethod: string | null;
  merchantBillRef: string | null;
  amount: string;
  feeAmount: string;
  netAmount: string;
  currency: string;
  status: string;
  statusDescription: string | null;
  receivedAt: string;
  allocatedAt: string | null;
  /** Null until the ledger posts it: the screen says "not yet posted" with the age. */
  ledgerEntryId: number | null;
  ledgerPostedAt: string | null;
}

export interface ProviderMessage {
  id: number;
  stage: string;
  rawAmount: string;
  currency: string;
  /** What the customer typed, verbatim. */
  billRefRaw: string | null;
  payerMasked: string | null;
  providerTime: string | null;
  matchMethod: string;
  decision: string;
  reasonCode: string | null;
  rawPayload: Record<string, unknown>;
  createdAt: string;
}

export interface PaymentDetail extends Omit<PaymentSummary, "request"> {
  request: RequestLink | null;
  messages: ProviderMessage[];
  suspenseCase: {
    id: number;
    reasonCode: string;
    status: string;
    resolution: string | null;
  } | null;
  webhooks: WebhookSummary[];
}

export interface CollectionPage<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

interface CommonQuery {
  page?: number;
  pageSize?: number;
  /** A table column's sort; the API sorts (contract → Collections). */
  sort?: SortState;
  status?: string;
  paybillId?: number;
  search?: string;
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive. */
  fromDay?: string;
  toDay?: string;
}

export type RequestListQuery = CommonQuery;

// Table column → the API field it sorts by. Only these columns are sortable.
export const REQUEST_SORT_FIELDS = {
  txn: "merchant_transaction_id",
  amount: "amount",
  status: "status",
  created: "created_at",
} as const;
export const PAYMENT_SORT_FIELDS = {
  amount: "amount",
  status: "status",
  received: "received_at",
} as const;
export const SUSPENSE_SORT_FIELDS = {
  amount: "amount",
  sla: "sla_deadline_at",
  created: "created_at",
} as const;
export const WEBHOOK_SORT_FIELDS = { attempts: "attempt_count", when: "created_at" } as const;

/** Lists that feed stat tiles carry the BFF's counts over the whole list. */
export interface RequestPage extends CollectionPage<RequestSummary> {
  totals: Record<string, number>;
  /** Money cards, over the filtered list (contract → Lists → Money cards). */
  money: Record<"requested" | "paid", MoneySum[]>;
}
export interface PaymentPage extends CollectionPage<PaymentSummary> {
  totals: Record<string, number>;
  /** Received payments with no ledger entry yet. */
  unposted: number;
  money: Record<"received" | "unposted", MoneySum[]>;
}

export interface PaymentListQuery extends CommonQuery {
  /** A merchant and an ISO currency: dashboard figures (COL-08) open the list on them. */
  merchantId?: number;
  currency?: string;
  source?: "" | "PUSH" | "C2B";
  /** Posted to the ledger: "yes", "no" or any. */
  posted?: "" | "yes" | "no";
}

// Labels for the backend's status enums (decided 2026-11-12); any other value shows as-is.

export const REQUEST_LOOKS: StatusLooks = {
  PENDING: { label: "Pending", tone: "warning" },
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const ATTEMPT_LOOKS: StatusLooks = {
  CREATED: { label: "Created", tone: "neutral" },
  SENT: { label: "Sent", tone: "info" },
  SUCCESS: { label: "Success", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  TIMED_OUT: { label: "Timed out", tone: "warning" },
  CANCELLED_BY_USER: { label: "Cancelled by customer", tone: "neutral" },
};

export const PAYMENT_LOOKS: StatusLooks = {
  ALLOCATED: { label: "Allocated", tone: "success" },
  SUSPENSE: { label: "In suspense", tone: "warning" },
  REFUNDED: { label: "Refunded", tone: "neutral" },
};

export const REFERENCE_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "info" },
  CONSUMED: { label: "Used", tone: "success" },
  EXPIRED: { label: "Expired", tone: "neutral" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

export const WEBHOOK_LOOKS: StatusLooks = {
  PENDING: { label: "Pending", tone: "warning" },
  DELIVERED: { label: "Delivered", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  DEAD: { label: "Dead", tone: "danger" },
};

export const DECISION_LOOKS: StatusLooks = {
  ACCEPTED: { label: "Accepted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "danger" },
  SUSPENSE: { label: "Suspense", tone: "warning" },
};

export const SOURCE_LABELS: Record<string, string> = { PUSH: "STK push", C2B: "Paybill (C2B)" };

const PAYMENT_MODES: Record<string, string> = {
  STK_PUSH: "STK push",
  STK_PUSH_WITH_FALLBACK: "STK push, SMS fallback",
};
/** A payment mode as words; a mode the portal doesn't know yet is shown in title case. */
export const paymentModeLabel = (mode: string) =>
  PAYMENT_MODES[mode] ?? mode.charAt(0) + mode.slice(1).toLowerCase().replace(/_/g, " ");

// Suspense queue (COL-04).

export interface StaffRef {
  id: number;
  name: string;
}

export interface SuspenseCase {
  id: number;
  status: string;
  statusDescription: string | null;
  reasonCode: string;
  /** Whole units, except a raw C2B message's amount, which may have cents (contract). */
  amount: string;
  currency: string;
  paybill: PaybillRef;
  receipt: string;
  billRefRaw: string | null;
  payerMasked: string | null;
  receivedPayment: { publicId: string; status: string } | null;
  c2bMessageId: number | null;
  takenBy: StaffRef | null;
  resolution: string | null;
  resolvedBy: StaffRef | null;
  resolvedAt: string | null;
  refundPayoutReference: string | null;
  createdAt: string;
  /** From the BFF (collection configuration); the portal never computes it. */
  slaDeadlineAt: string;
  updatedAt: string;
}

export interface SuspensePage extends CollectionPage<SuspenseCase> {
  totals: Record<string, number>;
  overdueOpen: number;
  /** Money held by matching cases over a received payment. */
  money: Record<"held", MoneySum[]>;
  /** Matching cases over a raw C2B message: their amounts may have cents, so they aren't summed. */
  rawCases: number;
}

export interface SuspenseListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  reasonCode?: string;
  paybillId?: number;
  overdue?: boolean;
  search?: string;
  fromDay?: string;
  toDay?: string;
}

export interface AllocationOption {
  merchantServiceId: number;
  merchantId: number;
  merchantName: string;
  merchantCode: string | null;
  serviceCode: string;
  currency: string;
  eligible: boolean;
  /** Why it can't take this money, in the service's words. */
  reason: string | null;
}

export const SUSPENSE_STATUS_LOOKS: StatusLooks = {
  OPEN: { label: "Open", tone: "warning" },
  IN_REVIEW: { label: "In review", tone: "info" },
  REFUND_PENDING: { label: "Refund pending", tone: "info" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export const RESOLUTION_LABELS: Record<string, string> = {
  ALLOCATED_TO_MERCHANT: "Allocated to the merchant",
  REFUNDED_TO_CUSTOMER: "Refunded to the customer",
  WRITTEN_OFF: "Written off",
};

// Merchant webhooks (COL-05).

export interface WebhookRow {
  id: number;
  merchantId: number;
  merchantName: string;
  /** The merchant's current URL, so staff can spot a wrong one. */
  webhookUrl: string | null;
  eventType: string;
  idempotencyKey: string;
  subject: {
    type: "PAYMENT_REQUEST" | "RECEIVED_PAYMENT" | string;
    publicId: string;
    label: string;
  } | null;
  status: string;
  statusDescription: string | null;
  nextAttemptAt: string | null;
  attemptCount: number;
  lastAttempt: WebhookAttempt | null;
  createdAt: string;
  updatedAt: string;
}

export interface WebhookAttempt {
  attemptNo?: number;
  httpStatus: number | null;
  responseMs: number | null;
  errorMessage: string | null;
  createdAt: string;
}

export interface WebhookDetail extends WebhookRow {
  payload: Record<string, unknown>;
  attempts: WebhookAttempt[];
}

export interface WebhookPage extends CollectionPage<WebhookRow> {
  totals: Record<string, number>;
}

export interface WebhookListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  eventType?: string;
  merchantId?: number;
  search?: string;
  fromDay?: string;
  toDay?: string;
}

export const WEBHOOK_EVENTS = [
  "PAYMENT_SUCCESS",
  "PAYMENT_FAILED",
  "PAYMENT_EXPIRED",
  "SUSPENSE_ALLOCATED",
  "REFERENCE_EXPIRED",
  "REFUND_SUCCESS",
  "REFUND_FAILED",
] as const;

// Paybill messages (COL-03).

export interface PaybillMessage {
  id: number;
  paybill: PaybillRef;
  stage: string;
  receipt: string;
  /** Exactly as the provider sent it; may have cents. */
  rawAmount: string;
  currency: string;
  /** What the customer typed, verbatim. */
  billRefRaw: string | null;
  /** E.164 digits: shown in full here (decided 2026-11-12); null when the provider sent none. */
  payerNumber: string | null;
  payerMasked: string | null;
  providerTime: string | null;
  matchMethod: string;
  matchedService: { merchantId: number; merchantName: string; serviceCode: string } | null;
  matchedReferenceCode: string | null;
  decision: string;
  reasonCode: string | null;
  createdAt: string;
}

export interface PaybillMessageDetail extends PaybillMessage {
  rawPayload: Record<string, unknown>;
  receivedPayment: { publicId: string; status: string } | null;
  suspenseCase: { id: number; status: string } | null;
}

export interface MessagePage extends CollectionPage<PaybillMessage> {
  totals: Record<string, number>;
}

export interface MessageListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  paybillId?: number;
  stage?: "" | "VALIDATION" | "CONFIRMATION";
  decision?: string;
  reasonCode?: string;
  search?: string;
  fromDay?: string;
  toDay?: string;
}

export const MESSAGE_SORT_FIELDS = { amount: "raw_amount", received: "created_at" } as const;

// Providers and paybills (COL-06).

export interface PaybillView {
  id: number;
  accountType: string;
  shortcode: string;
  name: string;
  currency: string;
  status: string;
  statusDescription: string | null;
  linkedMerchants: number;
  referenceCodeLength: number | null;
  updatedAt: string;
}

export interface ProviderView {
  id: number;
  code: string;
  name: string;
  providerType: string;
  countryCode: string;
  status: string;
  statusDescription: string | null;
  updatedAt: string;
  paybills: PaybillView[];
}

export const ENABLED_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  DISABLED: { label: "Disabled", tone: "neutral" },
};

// Collection fee plans (COL-07).

export interface BandView {
  minAmount: string;
  maxAmount: string | null;
  fixedFee: string;
  percentBps: number;
  minFee: string;
  maxFee: string | null;
}

export interface FeePlanView {
  id: number;
  code: string;
  name: string;
  currency: string;
  status: string;
  statusDescription: string | null;
  bands: BandView[];
  /** Merchant services on the plan right now. */
  currentUsage: number;
  createdAt: string;
  updatedAt: string;
}

export interface FeePlanUsage {
  merchantId: number;
  merchantName: string;
  serviceCode: string;
  effectiveFrom: string;
  effectiveTo: string | null;
  current: boolean;
}

export interface FeePlanDetail extends FeePlanView {
  usage: FeePlanUsage[];
}

export interface FeePlanPage extends CollectionPage<FeePlanView> {
  totals: Record<string, number>;
}

export interface FeePlanListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  currency?: string;
  search?: string;
}

export const FEE_PLAN_SORT_FIELDS = { plan: "code", created: "created_at" } as const;

export interface FeePreview {
  amount: string;
  fee: string;
  currency: string;
  band: { minAmount: string; maxAmount: string | null };
}

// Collections dashboard (COL-08). Every figure comes from the BFF; the portal adds nothing up.

export interface CollectionsDashboard extends CollectionsFigures {
  requests: { total: number; byStatus: Record<string, number> };
  pushSuccess: {
    providerName: string;
    paybill: { id: number; shortcode: string };
    success: number;
    failed: number;
    timedOut: number;
    cancelledByUser: number;
    /** Null when nothing was tried in the period. */
    successRateBps: number | null;
  }[];
  received: {
    paybill: { id: number; shortcode: string };
    providerName: string;
    currency: string;
    count: number;
    amount: string;
  }[];
  suspense: { open: number; inReview: number; pastSla: number };
  unposted: {
    count: number;
    oldest: {
      publicId: string;
      receipt: string;
      amount: string;
      currency: string;
      receivedAt: string;
    }[];
  };
  webhooks: {
    failed: number;
    dead: number;
    byMerchant: { merchantId: number; merchantName: string; failed: number; dead: number }[];
  };
  outbox: Record<string, number>;
  /** The period in buckets for the line reports (contract → Analytics fields). */
  series: {
    unit: "hour" | "day" | "week";
    buckets: {
      /** The bucket's first instant (UTC). */
      start: string;
      received: MoneyCount[];
      /** Push success for requests created in the bucket; null when no push ended there. */
      pushRateBps: number | null;
    }[];
  };
  /** The five merchants collecting most in each currency. */
  topMerchants: (MoneyCount & { merchantId: number; merchantName: string })[];
  /** The period of equal length just before this one, for the comparison and dashed line. */
  previous: CollectionsFigures & {
    from: string;
    to: string;
    series: { buckets: { start: string; received: MoneyCount[] }[] };
  };
}

/** The figures compared with the previous period (contract → Analytics fields). */
export interface CollectionsFigures {
  /** Received payments per currency, with the fees charged on them. */
  collected: (MoneyCount & { feeAmount: string })[];
  /** Received payments that never went to suspense. */
  autoMatched: { matched: number; received: number; rateBps: number | null };
  /** Every push: SUCCESS against SUCCESS + FAILED + TIMED_OUT + CANCELLED_BY_USER. */
  pushRate: { success: number; ended: number; rateBps: number | null };
  /** Push sent → payment received, nearest-rank percentiles. */
  timeToPaySeconds: { count: number; p50: number | null; p95: number | null };
}

export type { MoneyCount } from "@/lib/dashboard-series";

// STK pushes (contract → STK pushes): every push attempt, read-only.

export const PUSH_SORT_FIELDS = { sent: "sent_at", amount: "amount" } as const;

export interface PushListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  merchantId?: number;
  paybillId?: number;
  /** The provider's result code, exactly as it sent it. */
  resultCode?: string;
  search?: string;
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive, on when the push was sent. */
  fromDay?: string;
  toDay?: string;
}

export interface PushRow {
  id: number;
  attemptNo: number;
  request: { publicId: string; merchantTransactionId: string; status: string };
  merchantId: number | null;
  merchantName: string | null;
  paybill: PaybillRef;
  provider: { code: string; name: string };
  /** Full number, as on payment requests (decided 2026-11-13). */
  payerMsisdn: string;
  payerMasked: string;
  amount: string;
  currency: string;
  status: string;
  statusDescription: string | null;
  resultCode: string | null;
  providerRequestId: string | null;
  sentAt: string | null;
  /** Null while the push is live. */
  endedAt: string | null;
  durationSeconds: number | null;
}

export interface PushPage extends CollectionPage<PushRow> {
  /** Per status, over the whole list. */
  totals: Record<string, number>;
  /** Over the filtered list. */
  money: Record<"pushed" | "paid", MoneySum[]>;
}

import type { SortState } from "@/components/data-table/sorting";
import type { MoneyCount as SeriesMoney, SeriesUnit } from "@/lib/dashboard-series";
import type { MoneySum } from "@/lib/money-cards";
import type { StatusLooks } from "@/lib/status";
import type { DestinationType } from "./beneficiaries";

// Payouts (spec PAY-01; contract → Payouts). Money is whole-unit strings; destinations only masked.

export interface ProviderRef {
  id: number;
  code: string;
  name: string;
}

export interface PayoutSummary {
  publicId: string;
  merchantId: number;
  merchantName: string;
  clientReference: string;
  purpose: string;
  originSystem: string;
  /** e.g. `suspense_case:4`; see `originHref`. */
  originReference: string | null;
  recipientName: string;
  destinationType: string;
  destinationMasked: string;
  /** The bank, or the destination provider; null when neither is set. */
  destinationInstitution: string | null;
  /** From the live or last attempt; null before the first submission. */
  rail: string | null;
  provider: ProviderRef | null;
  amount: string;
  feeAmount: string;
  totalDebit: string;
  currency: string;
  status: string;
  failureCode: string | null;
  failureDetail: string | null;
  batch: { id: number; publicId: string; clientBatchReference: string } | null;
  createdAt: string;
  updatedAt: string;
}

export interface PayoutAttemptEvent {
  fromStatus: string | null;
  toStatus: string;
  source: string;
  resultCode: string | null;
  detail: Record<string, unknown> | null;
  actor: string | null;
  createdAt: string;
}

export interface PayoutMessage {
  id: number;
  messageType: string;
  providerMessageId: string;
  receivedAt: string;
  processedAt: string | null;
  /** As the provider sent it, phone and account numbers masked by the BFF. */
  rawPayload: unknown;
}

export interface PayoutAttempt {
  attemptNo: number;
  status: string;
  rail: string;
  provider: ProviderRef;
  amount: string;
  requestId: string;
  receipt: string | null;
  resultCode: string | null;
  resultDesc: string | null;
  /** Only on a FAILED attempt: false means it is safe to retry (PAY-04). */
  failureIsFinal: boolean | null;
  recipientNameReturned: string | null;
  providerFee: string | null;
  statusCheckCount: number;
  submittedAt: string | null;
  completedAt: string | null;
  events: PayoutAttemptEvent[];
  messages: PayoutMessage[];
}

export interface Principal {
  type: string;
  name: string;
}

export interface PayoutDetail extends PayoutSummary {
  countryCode: string;
  narration: string | null;
  scheduledFor: string | null;
  requestedBy: Principal | null;
  fundsReservedAt: string | null;
  submittedAt: string | null;
  completedAt: string | null;
  route: {
    id: number;
    rail: string;
    priority: number;
    minAmount: string;
    maxAmount: string;
  } | null;
  fundingAccount: { id: number; name: string; accountType: string; providerName: string } | null;
  /** The ledger hold `payout:<id>`; null before funds are reserved. */
  hold: {
    reference: string;
    status: string;
    amount: string;
    createdAt: string;
    closedAt: string | null;
  } | null;
  attempts: PayoutAttempt[];
  approvals: {
    decision: string;
    approver: Principal | null;
    comment: string | null;
    decidedAt: string;
  }[];
  screening: {
    screeningType: string;
    vendor: string;
    vendorReference: string | null;
    result: string;
    reviewOutcome: string | null;
    reviewedBy: string | null;
    checkedAt: string;
  }[];
  webhooks: {
    id: number;
    eventType: string;
    status: string;
    attemptCount: number;
    nextAttemptAt: string | null;
    deliveredAt: string | null;
    createdAt: string;
  }[];
}

export interface PayoutOptions {
  merchants: { id: number; name: string }[];
  providers: ProviderRef[];
  currencies: string[];
  /** Merchants whose payouts are enabled: where a bulk file can be uploaded (PAY-02). */
  uploadMerchants: { id: number; name: string; currency: string }[];
  beneficiaryMerchants: BeneficiaryMerchantOption[];
  banks: BeneficiaryInstitutionOption[];
  mobileProviders: BeneficiaryInstitutionOption[];
}

export interface FundingAccount {
  id: number;
  name: string;
  providerCode: string;
  providerName: string;
  accountType: FundingAccountType;
  identifierMasked: string;
  currency: string;
  lowBalanceThreshold: string;
  version: string;
  availableBalance: string | null;
  balanceSource: BalanceSource | null;
  reportedAt: string | null;
  belowThreshold: boolean | null;
  stale: boolean;
  pendingBalanceQuery: {
    requestId: string;
    status: "PENDING";
    requestedAt: string;
  } | null;
}

export const FUNDING_ACCOUNT_TYPE_LABELS = {
  B2C_SHORTCODE: "B2C shortcode",
  BANK_ACCOUNT: "Bank account",
  AGGREGATOR_WALLET: "Aggregator wallet",
} as const;
export type FundingAccountType = keyof typeof FUNDING_ACCOUNT_TYPE_LABELS;

export const BALANCE_SOURCE_LABELS = {
  BALANCE_QUERY: "Balance query",
  RESULT_CALLBACK: "Result callback",
  STATEMENT: "Statement",
  MANUAL: "Manual report",
} as const;
export type BalanceSource = keyof typeof BALANCE_SOURCE_LABELS;

export interface FundingAccounts {
  accounts: FundingAccount[];
  staleAfterSeconds: number;
}

export interface FundingBalanceHistoryItem {
  availableBalance: string;
  source: BalanceSource;
  reportedAt: string;
}

export interface FundingBalanceQuery {
  requestId: string;
  status: "PENDING";
  requestedAt: string;
}

export interface PayoutRoutingProvider extends ProviderRef {
  providerType: string;
  countryCode: string;
  status: string;
  version: string;
}

export interface PayoutRoutingAccount {
  id: number;
  name: string;
  provider: ProviderRef;
  accountType: string;
  identifierMasked: string;
  currency: string;
  status: string;
  version: string;
}

export type PayoutRouteAccount = Omit<PayoutRoutingAccount, "version">;

export interface PayoutRoute {
  id: number;
  countryCode: string;
  destinationType: string;
  rail: string;
  destinationProviderId: number | null;
  destinationProvider: ProviderRef | null;
  payoutAccountId: number;
  payoutAccount: PayoutRouteAccount;
  minAmount: string;
  maxAmount: string;
  priority: number;
  active: boolean;
  version: string;
}

export interface PayoutRoutePage {
  items: PayoutRoute[];
}

export interface PayoutRoutingOptions {
  countries: string[];
  destinationTypes: string[];
  rails: string[];
  providers: PayoutRoutingProvider[];
  fundingAccounts: PayoutRoutingAccount[];
  banks: {
    id: number;
    code: string;
    name: string;
    countryCode: string;
    pesalinkEnabled: boolean;
    eftEnabled: boolean;
    status: string;
  }[];
}

export interface PayoutRouteWriteBody {
  country_code: string;
  destination_type: string;
  rail: string;
  destination_provider_id: number | null;
  payout_account_id: number;
  min_amount: string;
  max_amount: string;
  priority: number;
  active: boolean;
  version?: string;
}

export interface PayoutRoutePreviewInput {
  country_code: string;
  destination_type: string;
  destination_provider_id: number | null;
  amount: string;
}

export interface PayoutRoutePreview {
  route: PayoutRoute | null;
  fundingAccount: PayoutRouteAccount | null;
}

export type PayoutFeeRoundingMode = "HALF_UP" | "UP" | "DOWN";

export interface PayoutFeePlanBand {
  minAmount: string;
  maxAmount: string | null;
  fixedFee: string;
  percentBps: number;
  minFee: string;
  maxFee: string | null;
}

export interface PayoutFeePlan {
  id: number;
  code: string;
  name: string;
  currency: string;
  roundingMode: PayoutFeeRoundingMode;
  status: string;
  statusDescription: string | null;
  bands: PayoutFeePlanBand[];
  currentUsage: number;
  scheduledUsage: number;
  createdAt: string;
  updatedAt: string;
}

export interface PayoutFeePlanUsage {
  merchantId: number;
  merchantName: string;
  destinationType: string | null;
  effectiveFrom: string;
  effectiveTo: string | null;
  current: boolean;
  scheduled: boolean;
}

export interface PayoutFeePlanDetail extends PayoutFeePlan {
  usage: PayoutFeePlanUsage[];
}

export interface PayoutFeePlanPage {
  items: PayoutFeePlan[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: Record<string, number>;
}

export interface PayoutFeePlanListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  currency?: string;
  search?: string;
}

export const PAYOUT_FEE_PLAN_SORT_FIELDS = { plan: "code", created: "created_at" } as const;

// Payout webhooks (PAY-10).

export interface PayoutWebhookAttempt {
  attemptNo: number;
  httpStatus: number | null;
  responseMs: number | null;
  errorMessage: string | null;
  attemptedAt: string;
}

export interface PayoutWebhook {
  id: number;
  merchantId: number;
  merchantName: string;
  webhookUrl: string | null;
  eventType: string;
  idempotencyKey: string;
  subject: {
    type: "PAYOUT" | "PAYOUT_BATCH";
    publicId: string;
    label: string;
  } | null;
  status: string;
  statusDescription: string | null;
  nextAttemptAt: string | null;
  attemptCount: number;
  lastAttempt: PayoutWebhookAttempt | null;
  createdAt: string;
  version: string;
}

export interface PayoutWebhookDetail extends PayoutWebhook {
  payload: Record<string, unknown>;
  attempts: PayoutWebhookAttempt[];
}

export interface PayoutWebhookPage {
  items: PayoutWebhook[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: Record<string, number>;
}

export interface PayoutWebhookListQuery {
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

export const PAYOUT_WEBHOOK_EVENTS = [
  "PAYOUT_SUCCESS",
  "PAYOUT_FAILED",
  "PAYOUT_RETURNED",
  "BATCH_COMPLETED",
  "PAYOUT_PENDING_APPROVAL",
] as const;

export const PAYOUT_WEBHOOK_SORT_FIELDS = {
  attempts: "attempt_count",
  created: "created_at",
  nextAttempt: "next_attempt_at",
} as const;

export interface DeadPayoutWebhookSummary {
  count: number;
  webhookUrl: string | null;
}

export interface PayoutFeePreview {
  amount: string;
  fee: string;
  totalDebit: string;
  currency: string;
  roundingMode: PayoutFeeRoundingMode;
  band: { minAmount: string; maxAmount: string | null };
}

export interface BeneficiaryMerchantOption {
  id: number;
  name: string;
  countryCode: string;
}

export interface BeneficiaryCreateBody {
  merchant_id: number;
  country_code: string;
  destination_type: DestinationType;
  display_name: string;
  phone_number?: string;
  mobile_provider?: string;
  bank_code?: string;
  account_number?: string;
  business_shortcode?: string;
  business_account_ref?: string;
}

export interface BeneficiaryInstitutionOption {
  code: string;
  name: string;
  countryCode: string;
}

export interface PayoutListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  merchantId?: number;
  rail?: "" | keyof typeof RAIL_LABELS;
  destinationType?: "" | keyof typeof DESTINATION_TYPE_LABELS;
  originSystem?: "" | keyof typeof ORIGIN_LABELS;
  purpose?: "" | keyof typeof PURPOSE_LABELS;
  providerId?: number;
  batchId?: number;
  /** ISO code; added with PAY-11 so per-currency figures open a matching list. */
  currency?: string;
  /** Exact `failure_code`; added with PAY-11. */
  failureCode?: string;
  search?: string;
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive. */
  fromDay?: string;
  toDay?: string;
}

export interface PayoutPage {
  items: PayoutSummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  /** Payouts per status over the whole list, whatever the filter. */
  totals: Record<string, number>;
  /** Money cards, over the filtered list (contract → Lists → Money cards). */
  money: Record<"total" | "paid" | "in_flight", MoneySum[]>;
}

// Table column → the API field it sorts by. Only these columns are sortable.
export const PAYOUT_SORT_FIELDS = {
  amount: "amount",
  status: "status",
  created: "created_at",
} as const;

// The service's enums (docs/sql/payout_schema.sql), all listed (decided 2026-11-12).

export const PAYOUT_LOOKS: StatusLooks = {
  RECEIVED: { label: "Received", tone: "neutral" },
  VALIDATED: { label: "Validated", tone: "neutral" },
  FUNDS_RESERVED: { label: "Funds reserved", tone: "info" },
  PENDING_APPROVAL: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  SUBMITTED: { label: "Submitted", tone: "info" },
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  UNKNOWN: { label: "Unknown", tone: "warning" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
  RETURNED: { label: "Returned", tone: "danger" },
};

export const PAYOUT_ATTEMPT_LOOKS: StatusLooks = {
  CREATED: { label: "Created", tone: "neutral" },
  SUBMITTED: { label: "Submitted", tone: "info" },
  ACCEPTED: { label: "Accepted", tone: "info" },
  SUCCESS: { label: "Paid", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  UNKNOWN: { label: "Unknown", tone: "warning" },
};

export const HOLD_LOOKS: StatusLooks = {
  ACTIVE: { label: "Held", tone: "warning" },
  CAPTURED: { label: "Captured", tone: "success" },
  RELEASED: { label: "Released", tone: "neutral" },
};

export const SCREENING_LOOKS: StatusLooks = {
  CLEAR: { label: "Clear", tone: "success" },
  HIT: { label: "Hit", tone: "danger" },
  REVIEW: { label: "Review", tone: "warning" },
  ERROR: { label: "Error", tone: "danger" },
};

export const PAYOUT_WEBHOOK_LOOKS: StatusLooks = {
  PENDING: { label: "Pending", tone: "warning" },
  DELIVERED: { label: "Delivered", tone: "success" },
  FAILED: { label: "Failed", tone: "danger" },
  DEAD: { label: "Dead", tone: "danger" },
};

export const PURPOSE_LABELS = {
  DISBURSEMENT: "Disbursement",
  SALARY: "Salary",
  SUPPLIER: "Supplier",
  SETTLEMENT: "Settlement",
  REFUND: "Refund",
  REMITTANCE: "Remittance",
  OTHER: "Other",
} as const;

export const ORIGIN_LABELS = {
  MERCHANT_API: "Merchant API",
  MERCHANT_PORTAL: "Merchant portal",
  BATCH: "Bulk file",
  SETTLEMENT_JOB: "Settlement job",
  COLLECTION_REFUND: "Collection refund",
  REMITTANCE: "Remittance",
} as const;

export const DESTINATION_TYPE_LABELS = {
  MOBILE_MONEY: "Mobile money",
  BANK_ACCOUNT: "Bank account",
  PESALINK_PHONE: "PesaLink phone",
  TILL: "Till",
  PAYBILL: "Paybill",
} as const;

export const RAIL_LABELS = {
  MOBILE_MONEY: "Mobile money",
  PESALINK: "PesaLink",
  BANK_EFT: "Bank EFT",
  RTGS: "RTGS",
  B2B: "B2B",
} as const;

export const SCREENING_TYPE_LABELS: Record<string, string> = {
  SANCTIONS: "Sanctions",
  PEP: "PEP",
  FRAUD_RULES: "Fraud rules",
  VELOCITY: "Velocity",
};

export const PRINCIPAL_LABELS: Record<string, string> = {
  ORGANISATION_USER: "Merchant user",
  ORGANISATION_APP: "Merchant app",
  PLATFORM_STAFF: "Staff",
};

export const labelOf = (labels: Readonly<Record<string, string>>, value: string) =>
  labels[value] ?? value;

/**
 * Where a payout's `origin_reference` leads in the portal: `suspense_case:<id>` opens that case
 * (COL-04). Other origins have no screen yet and stay as text.
 */
export function originHref(reference: string | null): string | null {
  const match = reference?.match(/^suspense_case:(\d+)$/);
  return match ? `/collections/suspense/${match[1]}` : null;
}

/** The payout's own page. */
export const payoutHref = (publicId: string) => `/payouts/list/${publicId}`;

// Approval queue (spec PAY-03; contract → Payout approval queue).

export interface ApprovalItem {
  subjectType: "PAYOUT" | "BATCH";
  publicId: string;
  /** The payout's client reference, or the batch's. */
  reference: string;
  /** STAFF: payout approvers decide. MERCHANT: the merchant's checkers do; read-only here. */
  queue: "STAFF" | "MERCHANT";
  merchantId: number;
  merchantName: string;
  originSystem: string;
  /** Null for a platform job. */
  maker: Principal | null;
  amount: string;
  feeAmount: string;
  totalDebit: string;
  currency: string;
  itemCount: number;
  /** Null for a batch. */
  beneficiary: {
    recipientName: string;
    destinationMasked: string;
    destinationInstitution: string | null;
    /** The saved beneficiary's; null for a one-off destination. */
    verificationStatus: string | null;
  } | null;
  screening: { screeningType: string; result: string; reviewOutcome: string | null }[];
  /** The merchant's debits today (EAT), this item included, against its daily limit. */
  merchantToday: { debited: string; dailyLimit: string; currency: string };
  waitingSince: string;
  updatedAt: string;
  /** Approval waits until screening is closed (decided 2026-11-12); rejection doesn't. */
  screeningOpen: boolean;
  canDecide: boolean;
  cannotDecideReason: string | null;
}

export interface ApprovalQuery {
  page?: number;
  pageSize?: number;
  queue: "STAFF" | "MERCHANT";
  merchantId?: number;
  subjectType?: "" | "PAYOUT" | "BATCH";
}

export interface ApprovalPage {
  items: ApprovalItem[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: { STAFF: number; MERCHANT: number };
  /** Money cards, over the filtered list (contract → Lists → Money cards). */
  money: Record<"waiting", MoneySum[]>;
}

export const VERIFICATION_LOOKS: StatusLooks = {
  VERIFIED: { label: "Verified", tone: "success" },
  UNVERIFIED: { label: "Not verified", tone: "warning" },
  NAME_MISMATCH: { label: "Name mismatch", tone: "danger" },
  FAILED: { label: "Check failed", tone: "danger" },
};

export const BENEFICIARY_STATUS_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  DISABLED: { label: "Disabled", tone: "neutral" },
};

export interface BeneficiaryEnquiry {
  id: number;
  provider: string;
  result: string;
  returnedName: string | null;
  matchScore: number | null;
  requestedAt: string;
}

export interface BeneficiarySummary {
  publicId: string;
  merchantId: number;
  merchantName: string;
  destinationType: string;
  countryCode: string;
  displayName: string;
  destinationMasked: string;
  institution: { code: string; name: string } | null;
  verifiedName: string | null;
  verificationStatus: string;
  verifiedAt: string | null;
  isSettlementAccount: boolean;
  status: string;
  statusDescription: string | null;
  createdBy: Principal | null;
  lastEnquiry: Omit<BeneficiaryEnquiry, "id" | "provider"> | null;
  createdAt: string;
  updatedAt: string;
}

export interface BeneficiaryDetail extends BeneficiarySummary {
  enquiries: BeneficiaryEnquiry[];
  payouts: { count: number; lastAt: string | null };
}

export interface BeneficiaryQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  search?: string;
  merchantId?: number;
  destinationType?: "" | DestinationType;
  verificationStatus?: "" | "UNVERIFIED" | "VERIFIED" | "NAME_MISMATCH" | "FAILED";
  status?: "" | "ACTIVE" | "DISABLED";
}

export interface BeneficiaryPage {
  items: BeneficiarySummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: Record<string, number>;
}

export const BENEFICIARY_SORT_FIELDS = {
  displayName: "display_name",
  createdAt: "created_at",
  updatedAt: "updated_at",
} as const;

// Payouts needing attention (spec PAY-04; contract → Payouts needing attention).

export interface AttentionItem extends PayoutSummary {
  /** Decided by the BFF: UNKNOWN, STUCK (past the provider's limit) or RETRYABLE. */
  reason: "UNKNOWN" | "STUCK" | "RETRYABLE";
  attempt: {
    attemptNo: number;
    status: string;
    provider: ProviderRef;
    requestId: string;
    /** Exactly as the provider sent them. */
    resultCode: string | null;
    resultDesc: string | null;
    failureIsFinal: boolean | null;
    submittedAt: string | null;
    statusCheckCount: number;
    lastStatusCheckAt: string | null;
  };
  maxUnknownAgeSeconds: number | null;
  /** Never both: while an attempt is live, a retry could pay twice. */
  canStatusQuery: boolean;
  canRetry: boolean;
}

export interface AttentionQuery {
  page?: number;
  pageSize?: number;
  reason?: "" | AttentionItem["reason"];
  providerId?: number;
}

export interface AttentionPage {
  items: AttentionItem[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: Record<string, number>;
  /** Money cards, over the filtered list (contract → Lists → Money cards). */
  money: Record<"at_stake", MoneySum[]>;
}

export const ATTENTION_LOOKS: StatusLooks = {
  UNKNOWN: { label: "Unknown", tone: "warning" },
  STUCK: { label: "Stuck", tone: "danger" },
  RETRYABLE: { label: "Can retry", tone: "info" },
};

// Screening review (spec PAY-05; contract → Screening review).

export interface ScreeningItem {
  id: number;
  screeningType: string;
  vendor: string;
  vendorReference: string | null;
  result: string;
  checkedAt: string;
  reviewOutcome: string | null;
  reviewedBy: string | null;
  payout: {
    publicId: string;
    clientReference: string;
    merchantId: number;
    merchantName: string;
    recipientName: string;
    destinationMasked: string;
    amount: string;
    currency: string;
    status: string;
    maker: Principal | null;
  };
  /** The payout's other open results: a false positive lets it continue only at 0. */
  otherOpen: number;
  canReview: boolean;
  cannotReviewReason: string | null;
}

export interface ScreeningQuery {
  page?: number;
  pageSize?: number;
  state: "OPEN" | "CLOSED";
  screeningType?: string;
}

export interface ScreeningPage {
  items: ScreeningItem[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: { OPEN: number; CLOSED: number };
  /** Money cards, over the filtered list (contract → Lists → Money cards). */
  money: Record<"held", MoneySum[]>;
}

export const REVIEW_OUTCOME_LOOKS: StatusLooks = {
  FALSE_POSITIVE: { label: "False positive", tone: "success" },
  CONFIRMED_HIT: { label: "Confirmed hit", tone: "danger" },
};

// Bulk payout files (spec PAY-02; contract → Bulk payout files).

export interface MoneyCount {
  count: number;
  amount: string;
}

export interface BatchSummary {
  publicId: string;
  merchantId: number;
  merchantName: string;
  clientBatchReference: string;
  source: string;
  fileName: string | null;
  currency: string;
  itemCount: number;
  totalAmount: string;
  status: string;
  createdBy: Principal;
  /** Its payouts: succeeded (SUCCESS), failed (FAILED, CANCELLED, RETURNED), pending (the rest). */
  summary: { succeeded: MoneyCount; failed: MoneyCount; pending: MoneyCount };
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface BatchRowError {
  row: number;
  field: string;
  code: string;
  message: string;
}

export interface BatchDetail extends BatchSummary {
  validation: { rows: number; invalidRows: number; errors: BatchRowError[] };
  rejectedBy: "VALIDATION" | "APPROVER" | null;
  canCancel: boolean;
}

export interface BatchListQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: string;
  merchantId?: number;
  search?: string;
  fromDay?: string;
  toDay?: string;
}

export interface BatchPage {
  items: BatchSummary[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
  totals: Record<string, number>;
  /** Money cards, over the filtered list (contract → Lists → Money cards). */
  money: Record<"total", MoneySum[]>;
}

export const BATCH_SORT_FIELDS = { created: "created_at", total: "total_amount" } as const;

export const BATCH_LOOKS: StatusLooks = {
  RECEIVED: { label: "Received", tone: "neutral" },
  VALIDATING: { label: "Validating", tone: "info" },
  VALIDATED: { label: "Validated", tone: "neutral" },
  PENDING_APPROVAL: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "info" },
  PROCESSING: { label: "Processing", tone: "info" },
  COMPLETED: { label: "Completed", tone: "success" },
  PARTIALLY_COMPLETED: { label: "Partly completed", tone: "warning" },
  REJECTED: { label: "Rejected", tone: "danger" },
  CANCELLED: { label: "Cancelled", tone: "neutral" },
};

/** CSV only, one template, 5,000 rows and 5 MB (decided 2026-11-12). */
export const BATCH_TEMPLATE_PATH = "/templates/bulk-payouts.csv";
export const MAX_BATCH_BYTES = 5 * 1024 * 1024;
export const MAX_BATCH_ROWS = 5000;

export const batchHref = (publicId: string) => `/payouts/batches/${encodeURIComponent(publicId)}`;

/**
 * The row-error download, built from the BFF's validation result (never by re-reading the file):
 * one line per error, quoted so commas in messages survive.
 */
export function rowErrorsCsv(errors: readonly BatchRowError[]): string {
  const quote = (value: string | number) => `"${String(value).replace(/"/g, '""')}"`;
  return [
    "row,field,code,message",
    ...errors.map((e) => [e.row, e.field, e.code, e.message].map(quote).join(",")),
  ].join("\n");
}

// Payouts dashboard (PAY-11; contract → Payouts dashboard). Every figure comes from the BFF; the
// portal adds nothing up, and each count opens the list that shows it.

export type ApprovalQueueName = "STAFF" | "MERCHANT";
export type AttentionReason = "UNKNOWN" | "STUCK" | "RETRYABLE";

export interface PayoutsDashboard extends PayoutsFigures {
  /** Payouts created in the period, by status now; rail is the live or last attempt's. */
  payouts: {
    total: number;
    byStatus: Record<string, number>;
    byRail: { rail: string; count: number }[];
  };
  providerSuccess: {
    provider: ProviderRef;
    success: number;
    failed: number;
    returned: number;
    unknown: number;
    /** SUCCESS against SUCCESS + FAILED + RETURNED; null when none has ended. */
    successRateBps: number | null;
  }[];
  approvals: Record<ApprovalQueueName, { count: number; oldestWaitingSince: string | null }>;
  attention: Record<AttentionReason, number>;
  screening: { open: number; hit: number; review: number; oldestCheckedAt: string | null };
  float: { accounts: number; belowThreshold: number; stale: number };
  webhooks: {
    failed: number;
    dead: number;
    byMerchant: { merchantId: number; merchantName: string; failed: number; dead: number }[];
  };
  failureCodes: { failureCode: string; count: number }[];
  /** The five merchants paying out most in each currency. */
  topMerchants: (SeriesMoney & { merchantId: number; merchantName: string })[];
  series: {
    unit: SeriesUnit;
    buckets: {
      /** The bucket's first instant (UTC). */
      start: string;
      paid: SeriesMoney[];
      /** Success for payouts created in the bucket; null when none ended there. */
      successRateBps: number | null;
    }[];
  };
  /** The period of equal length just before this one, for the comparison and dashed line. */
  previous: PayoutsFigures & {
    from: string;
    to: string;
    series: { buckets: { start: string; paid: SeriesMoney[] }[] };
  };
}

/** The figures compared with the previous period (contract → Analytics fields). */
export interface PayoutsFigures {
  /** SUCCESS payouts per currency: what recipients got, and the fees merchants paid. */
  paidOut: (SeriesMoney & { feeAmount: string })[];
  successRate: SuccessRate;
  /** Submitted → completed for SUCCESS payouts, nearest-rank percentiles. */
  completionSeconds: { count: number; p50: number | null; p95: number | null };
}

export interface SuccessRate {
  success: number;
  /** SUCCESS + FAILED + RETURNED; CANCELLED never reached a provider. */
  ended: number;
  rateBps: number | null;
}

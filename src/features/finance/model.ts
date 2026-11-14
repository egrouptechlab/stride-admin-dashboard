/**
 * View models for finance (spec FIN-01, FIN-02, FIN-03, FIN-05; contract → Ledger), shared by
 * server and client. Money and balances are whole-unit strings; a balance may be negative only
 * where its account allows it.
 */
import type { SortState } from "@/components/data-table/sorting";
import type { MoneySum } from "@/lib/money-cards";
import type { StatusLooks } from "@/lib/status";

export interface LedgerHealth {
  healthy: boolean;
  breaks: number;
  checkedAt: string;
}

export interface LedgerControls {
  healthy: boolean;
  checkedAt: string;
  trialBalance: {
    currency: string;
    debitNormal: string;
    creditNormal: string;
    difference: string;
  }[];
  unbalancedEntries: {
    entryId: number;
    entryType: string;
    currency: string;
    totalDebit: string;
    totalCredit: string;
    createdAt: string;
  }[];
  balanceMismatches: {
    accountId: number;
    name: string;
    accountType: string;
    currency: string;
    storedBalance: string;
    linesBalance: string;
    difference: string;
  }[];
}

export interface LedgerAccount {
  id: number;
  name: string;
  accountType: string;
  ownerType: string;
  owner: { id: number; name: string } | null;
  currency: string;
  normalSide: "DEBIT" | "CREDIT";
  balance: string;
  allowNegative: boolean;
  status: string;
  version: number;
  updatedAt: string;
}

export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

export const ACCOUNT_SORT_FIELDS = { name: "name", balance: "balance" } as const;

export interface AccountQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  accountType?: string;
  ownerType?: string;
  currency?: string;
  status?: string;
  search?: string;
}

/** Where a ledger line came from, resolved by the BFF for linking. */
export interface SourceLink {
  kind: string;
  publicId: string;
}

export interface StatementLine {
  lineId: number;
  entryId: number;
  entryType: string;
  effectiveDate: string;
  createdAt: string;
  sourceSystem: string;
  sourceReference: string;
  source: SourceLink | null;
  description: string;
  debit: string;
  credit: string;
  balanceAfter: string;
}

export interface Statement extends Page<StatementLine> {
  account: LedgerAccount;
  from: string;
  to: string;
  /** From the BFF, whatever page is shown: the portal never sums lines. */
  openingBalance: string;
  closingBalance: string;
}

export interface StatementQuery {
  accountId: number;
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive. */
  fromDay: string;
  toDay: string;
  page?: number;
  pageSize?: number;
}

export interface LedgerEntry {
  id: number;
  entryType: string;
  sourceSystem: string;
  sourceReference: string;
  source: SourceLink | null;
  idempotencyKey: string;
  currency: string;
  totalAmount: string;
  description: string;
  effectiveDate: string;
  createdBy: { kind: "SERVICE" | "STAFF"; id?: number; name: string };
  createdAt: string;
  reversesEntryId: number | null;
  reversedByEntryId: number | null;
  /** For the caller, from the BFF (FIN-06): false once reversed, for a hold entry, or without the permission. */
  canReverse: boolean;
  cannotReverseReason: string | null;
  /** The approved adjustment an ADJUSTMENT entry was posted from. */
  adjustment: { id: number; requestedBy: string; decidedBy: string } | null;
  lines: {
    lineId: number;
    account: { id: number; name: string; accountType: string };
    debit: string;
    credit: string;
    balanceAfter: string;
  }[];
}

export interface MerchantBalance {
  merchantId: number;
  merchantName: string;
  currency: string;
  available: string;
  reserved: string;
  total: string;
  status: string;
  availableAccount: { id: number; version: number };
  reservedAccount: { id: number; version: number };
  activeHolds: { count: number; amount: string };
  updatedAt: string;
}

export const BALANCE_SORT_FIELDS = {
  merchant: "merchant_name",
  available: "available",
  total: "total",
} as const;

export interface BalanceQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  merchantId?: number;
  currency?: string;
  status?: string;
  search?: string;
}

export interface BalancePage extends Page<MerchantBalance> {
  /** Per status, over the whole list. */
  totals: Record<string, number>;
  /** Over the filtered list (contract → Lists → Money cards). */
  money: Record<"available" | "reserved", MoneySum[]>;
}

export interface Hold {
  id: number;
  holdReference: string;
  merchantId: number;
  merchantName: string;
  currency: string;
  amount: string;
  status: string;
  createdAt: string;
  expiresAt: string | null;
  expired: boolean;
  closedAt: string | null;
  payout: { publicId: string; clientReference: string; status: string } | null;
}

export const HOLD_SORT_FIELDS = { created: "created_at", amount: "amount" } as const;

export interface HoldQuery {
  page?: number;
  pageSize?: number;
  sort?: SortState;
  status?: "ACTIVE" | "CAPTURED" | "RELEASED";
  merchantId?: number;
  currency?: string;
  expired?: boolean;
  fromDay?: string;
  toDay?: string;
}

export interface HoldPage extends Page<Hold> {
  totals: Record<string, number>;
  money: Record<"held", MoneySum[]>;
}

// Labels for the ledger's enums (`psp_ledger`); any other value shows as-is.

export const ACCOUNT_TYPE_LABELS: Record<string, string> = {
  COLLECTION_CLEARING: "Collection clearing",
  PAYOUT_FLOAT: "Payout float",
  FLOAT_IN_TRANSIT: "Float in transit",
  PROVIDER_FEE_EXPENSE: "Provider fee expense",
  MERCHANT_AVAILABLE: "Merchant available",
  MERCHANT_RESERVED: "Merchant reserved",
  SUSPENSE: "Suspense",
  REFUND_PAYABLE: "Refund payable",
  FEE_REVENUE: "Fee revenue",
  FLOAT_FUNDING: "Float funding",
};

export const OWNER_TYPE_LABELS: Record<string, string> = {
  MERCHANT: "Merchant",
  COLLECTION_ACCOUNT: "Paybill",
  PAYOUT_ACCOUNT: "Funding account",
  PLATFORM: "Platform",
};

export const ENTRY_TYPE_LABELS: Record<string, string> = {
  PAYMENT_RECEIVED: "Payment received",
  SUSPENSE_IN: "Into suspense",
  SUSPENSE_ALLOCATE: "Suspense allocated",
  SUSPENSE_REFUND: "Suspense refunded",
  PAYOUT_RESERVE: "Payout reserved",
  PAYOUT_CAPTURE: "Payout paid",
  PAYOUT_RELEASE: "Payout released",
  PAYOUT_PROVIDER_FEE: "Provider fee",
  PAYOUT_RETURNED: "Payout returned",
  FLOAT_SWEEP: "Float sweep",
  FLOAT_FUNDING: "Float funding",
  REVERSAL: "Reversal",
  ADJUSTMENT: "Adjustment",
};

export const ACCOUNT_LOOKS: StatusLooks = {
  ACTIVE: { label: "Active", tone: "success" },
  FROZEN: { label: "Frozen", tone: "danger" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export const HOLD_LOOKS: StatusLooks = {
  ACTIVE: { label: "Held", tone: "warning" },
  CAPTURED: { label: "Captured", tone: "success" },
  RELEASED: { label: "Released", tone: "neutral" },
};

/** What freezing does, said before the controller confirms (spec FIN-01). */
export const FREEZE_EFFECT =
  "Payouts stop and incoming money can't be credited to these accounts until they are unfrozen.";

export const entryHref = (id: number) => `/finance/entries/${id}`;
export const statementHref = (accountId: number) => `/finance/accounts/${accountId}`;

/**
 * The page a ledger line's source opens (spec FIN-02): a received payment in collections, a
 * payout in payouts. Anything else has no page and shows as text.
 */
export function sourceHref(source: SourceLink | null): string | null {
  if (!source) return null;
  const id = encodeURIComponent(source.publicId);
  if (source.kind === "RECEIVED_PAYMENT") return `/collections/payments/${id}`;
  if (source.kind === "PAYOUT") return `/payouts/list/${id}`;
  return null;
}

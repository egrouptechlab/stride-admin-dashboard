/**
 * Department wallets as finance-service holds them, and the words the portal shows for their
 * statuses and refusals. Client-safe: nothing here reads the session or calls a service.
 *
 * A department wallet is a budget of Stride's own money, not a bank account: Finance allocates a
 * budget to it, and payments to payees are drawn from that budget. Allocations post nothing to the
 * ledger.
 */
import type { StatusTone } from "@/components/ui/status-badge";

export type WalletStatus = "ACTIVE" | "SUSPENDED" | "CLOSED";

export type Wallet = {
  walletId: string;
  /** The department's reference; Finance keeps no department list yet. */
  ownerId: string;
  currency: string;
  purposeCode: string;
  displayName: string;
  status: string;
  statusDescription: string | null;
  createdAt: string;
};

export type WalletBalance = {
  walletId: string;
  currency: string;
  /** Decimal strings. */
  available: string;
  reserved: string;
  balanceAsOf: string | null;
};

export type WalletAllocation = {
  allocationId: string;
  walletId: string;
  kind: string;
  status: string;
  reference: string;
  amount: string;
  currency: string;
  reason: string;
  proposedBy: number | null;
  approvedBy: number | null;
  rejectedBy: number | null;
  rejectionReason: string | null;
  createdAt: string;
  decidedAt: string | null;
};

export type WalletPage<T> = {
  records: T[];
  pageNumber: number;
  pageSize: number;
  totalRecords: number;
  totalPages: number;
};

/** One budget movement on a wallet's statement, and the position it left. */
export type WalletStatementLine = {
  movementId: number;
  movementType: string;
  effectiveAt: string;
  amount: string;
  availableAfter: string;
  reservedAfter: string;
  allocationId: string | null;
  paymentId: string | null;
  reference: string | null;
  payoutId: string | null;
  /** Who moved the budget; empty for a release or capture, which the payout result moved. */
  actorId: number | null;
};

/** A wallet's statement for a period: the positions before and at its end, and a page of movements. */
export type WalletStatement = {
  walletId: string;
  currency: string;
  from: string;
  to: string;
  openingAvailable: string;
  openingReserved: string;
  closingAvailable: string;
  closingReserved: string;
  lines: WalletPage<WalletStatementLine>;
};

export type WalletStatementQuery = {
  walletId: string;
  /** EAT calendar days, both included, `YYYY-MM-DD`. */
  fromDay: string;
  toDay: string;
  page: number;
  pageSize: number;
};

/** What each movement did to the budget, in the words Finance uses. */
export const MOVEMENT_TYPES: Readonly<Record<string, { label: string; note: string }>> = {
  ALLOCATION: { label: "Budget added", note: "An approved allocation" },
  RETURN: { label: "Budget returned", note: "Unspent budget taken back" },
  RESERVE: { label: "Reserved", note: "Held for a payment that was approved" },
  RELEASE: { label: "Released", note: "A payment did not go through; the hold is back" },
  CAPTURE: { label: "Spent", note: "A payment went through" },
};

export const WALLET_STATUSES: readonly WalletStatus[] = ["ACTIVE", "SUSPENDED", "CLOSED"];

export const WALLET_STATUS: Readonly<Record<string, { label: string; tone: StatusTone }>> = {
  ACTIVE: { label: "Active", tone: "success" },
  SUSPENDED: { label: "Suspended", tone: "warning" },
  CLOSED: { label: "Closed", tone: "neutral" },
};

export const ALLOCATION_KINDS: Readonly<Record<string, string>> = {
  ALLOCATION: "Allocation",
  RETURN: "Return",
};

export const ALLOCATION_STATUS: Readonly<Record<string, { label: string; tone: StatusTone }>> = {
  PENDING_APPROVAL: { label: "Awaiting approval", tone: "warning" },
  APPROVED: { label: "Approved", tone: "success" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};

export type WalletTab = "allocations" | "payments" | "statement";

/** Rows on a wallet's allocation and payment tabs unless the address says otherwise. */
export const WALLET_TAB_PAGE_SIZE = 25;

/** The address of a wallet's tab with its filters; the first page and default size are left out. */
export function walletTabHref(
  walletId: string,
  tab: WalletTab,
  filters: { kind?: string; status?: string; page?: number; pageSize?: number } = {}
): string {
  const query = new URLSearchParams({ tab });
  if (filters.kind) query.set("kind", filters.kind);
  if (filters.status) query.set("status", filters.status);
  if (filters.page && filters.page > 1) query.set("page", String(filters.page));
  if (filters.pageSize && filters.pageSize !== WALLET_TAB_PAGE_SIZE)
    query.set("size", String(filters.pageSize));
  return `/finance/wallets/${walletId}?${query}`;
}

export const MAX_DEPARTMENT_ID = 100;
export const MAX_DISPLAY_NAME = 150;
export const MAX_PURPOSE_CODE = 64;
export const MAX_ALLOCATION_REFERENCE = 64;
export const MIN_REASON = 3;
export const MAX_REASON = 200;

/** A purpose is an upper-case code (`EVENTS`, `MARKETING_2027`), as Finance stores it. */
export const PURPOSE_CODE = /^[A-Z][A-Z0-9_]{0,63}$/;

/** What someone typed as a purpose, as the code Finance wants: spaces and dashes become `_`. */
export function purposeCodeFrom(text: string): string {
  return text
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_]+/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** What a user may do on a wallet's page, from the permissions they hold and the wallet's status. */
export function walletAbilities(
  status: string,
  can: { propose: boolean; approve: boolean }
): {
  allocate: boolean;
  giveBack: boolean;
  pay: boolean;
  suspend: boolean;
  activate: boolean;
  close: boolean;
} {
  const active = status === "ACTIVE";
  return {
    // Finance's budget operations; a proposal waits for a different person.
    allocate: can.propose && active,
    // A return needs one person and is allowed while suspended, never once closed.
    giveBack: can.approve && (active || status === "SUSPENDED"),
    pay: can.propose && active,
    suspend: can.approve && active,
    activate: can.approve && status === "SUSPENDED",
    close: can.approve && (active || status === "SUSPENDED"),
  };
}

/** Whether the signed-in user may decide an allocation; never the person who proposed it. */
export function allocationDecision(
  allocation: Pick<WalletAllocation, "status" | "proposedBy">,
  selfId: number,
  can: { approve: boolean; reject: boolean }
): { approve: boolean; reject: boolean; own: boolean } {
  const pending = allocation.status === "PENDING_APPROVAL";
  const own = pending && allocation.proposedBy === selfId;
  return { approve: pending && !own && can.approve, reject: pending && can.reject, own };
}

export const WALLET_OPENED_MESSAGE = "Wallet opened. Allocate a budget to start using it.";
export const ALLOCATION_PROPOSED_MESSAGE =
  "Allocation proposed. Another person in Finance must approve it before it is added.";
export const RETURN_RECORDED_MESSAGE = "Budget returned. It is no longer available to this wallet.";

const REFUSALS: Readonly<Record<string, string>> = {
  WALLET_CONFLICT:
    "The wallet changed, or can't do this in its current state. Refresh to see where it stands.",
  INSUFFICIENT_ALLOCATION: "The wallet's budget doesn't cover this amount and the provider's fee.",
  SAME_ACTOR: "You proposed this; another person must approve it.",
  CONFLICTING_REPLAY:
    "A different request was already sent with this reference. Close this and start again.",
  FORBIDDEN:
    "Finance doesn't recognise you as part of the Finance team for wallets. Ask an administrator to assign the Finance team role in Identity.",
  UNAUTHORIZED: "Your sign-in to Finance wasn't accepted. Sign in again.",
  NOT_FOUND: "Finance has no such wallet, or wallets aren't switched on there yet.",
  PLATFORM_PAYMENT_NOT_PENDING: "This payment was already approved or rejected. Refresh to see it.",
  INSUFFICIENT_FLOAT:
    "The payout float doesn't have enough free to cover this payment and the provider's fee.",
  INSUFFICIENT_PLATFORM_FUNDS: "Stride's own money doesn't cover this.",
  QUOTE_REFUSED: "The provider wouldn't quote this payment.",
  PAYOUT_UNAVAILABLE: "Payout didn't answer. Try again shortly.",
};

/** A refusal in plain words followed by its code; an unknown code keeps the service's message. */
export function walletRefusalMessage(code: string | undefined, fallback: string): string {
  const words = code ? REFUSALS[code] : undefined;
  if (words) return `${words} (${code})`;
  return code ? `${fallback} (${code})` : fallback;
}

/** A wallet's name for lists and sentences: its display name, then the purpose and currency. */
export const walletTitle = (wallet: Pick<Wallet, "displayName">) => wallet.displayName;

/**
 * Reconciliation (spec FIN-04; contract → Reconciliation): view models and the rule that every
 * break links to the records on both sides. The BFF compares; nothing here works a figure out.
 */
import { eatDayToUtcRange, eatToday } from "@/lib/time";
import { entryHref, statementHref, type Page } from "./model";

const DEFAULT_DAYS = 7;
const DAY_MS = 86_400_000;

export const RECONCILIATION_CHECKS = ["collections", "suspense", "payout-holds", "float"] as const;
export type ReconciliationCheck = (typeof RECONCILIATION_CHECKS)[number];

export const CHECK_NAMES: Record<ReconciliationCheck, { name: string; compares: string }> = {
  collections: {
    name: "Collections to ledger",
    compares: "Received payments against the entries posted from them",
  },
  suspense: {
    name: "Suspense",
    compares: "Each paybill's suspense balance against its open cases",
  },
  "payout-holds": { name: "Payouts to holds", compares: "Ended payouts against their holds" },
  float: { name: "Float", compares: "Provider-reported balances against the float in the ledger" },
};

export const BREAK_LABELS: Record<string, string> = {
  NOT_POSTED: "Not posted",
  NO_PAYMENT: "No payment",
  AMOUNT_DIFFERS: "Amounts differ",
  TOTALS_DIFFER: "Totals differ",
  NOT_CAPTURED: "Paid, hold not captured",
  NOT_RELEASED: "Ended, hold not released",
  HOLD_STILL_ACTIVE: "Hold still active",
  DIFFERS: "Balances differ",
  NOT_REPORTED: "Never reported",
};

export interface CheckSummary {
  check: ReconciliationCheck;
  breaks: number;
  /** Collections only: payments received under 15 minutes ago, not yet posted. */
  posting: number;
  compared: number;
}

export interface ReconciliationSummary {
  checkedAt: string;
  from: string;
  to: string;
  checks: CheckSummary[];
}

type PaybillRef = { id: number; shortcode: string };

export type ReconciliationBreak =
  | {
      check: "collections";
      kind: string;
      day: string;
      paybill: PaybillRef | null;
      currency: string;
      clearingAccountId: number | null;
      payment: { publicId: string; receipt: string; amount: string; receivedAt: string } | null;
      entry: { id: number; amount: string; createdAt: string } | null;
      sourceAmount: string;
      ledgerAmount: string;
      difference: string;
    }
  | {
      check: "suspense";
      kind: string;
      paybill: PaybillRef;
      paybillId: number;
      currency: string;
      suspenseAccountId: number;
      ledgerBalance: string;
      openCases: { count: number; amount: string };
      difference: string;
    }
  | {
      check: "payout-holds";
      kind: string;
      payoutPublicId: string;
      merchantId: number;
      merchantName: string;
      payout: { clientReference: string; status: string; totalDebit: string; currency: string };
      hold: { id: number; reference: string; status: string; amount: string } | null;
      difference?: undefined;
    }
  | {
      check: "float";
      kind: string;
      fundingAccount: { id: number; name: string; identifierMasked: string };
      currency: string;
      floatAccountId: number | null;
      providerBalance: string | null;
      reportedAt: string | null;
      stale: boolean;
      ledgerBalance: string;
      /** Provider − ledger, exact to the cent; null when never reported. */
      difference: string | null;
    };

export interface BreakPage extends Page<ReconciliationBreak> {
  totals: Record<string, number>;
}

export interface ReconciliationQuery {
  /** EAT calendar days, `YYYY-MM-DD`, both inclusive. */
  fromDay: string;
  toDay: string;
}
export interface BreakQuery extends ReconciliationQuery {
  check: ReconciliationCheck;
  page?: number;
  pageSize?: number;
}

/**
 * The period from the page's `from` and `to` URL parameters (EAT days, both inclusive), or the
 * contract's default when they are missing, malformed or reversed: the last 7 EAT days, today
 * included.
 */
export function reconciliationPeriod(
  from: unknown,
  to: unknown,
  now: Date = new Date()
): ReconciliationQuery {
  if (typeof from === "string" && typeof to === "string") {
    try {
      eatDayToUtcRange(from, to);
      return { fromDay: from, toDay: to };
    } catch {
      // Not a period; fall through to the default.
    }
  }
  const toDay = eatToday(now);
  const fromDay = new Date(Date.parse(`${toDay}T00:00:00Z`) - (DEFAULT_DAYS - 1) * DAY_MS)
    .toISOString()
    .slice(0, 10);
  return { fromDay, toDay };
}

type Link = { label: string; href: string } | null;

/** What `breakLinks` needs of a break: enough to name both sides. */
export type BreakSides =
  | {
      check: "collections";
      kind: string;
      day: string;
      paybill: PaybillRef | null;
      payment: { publicId: string } | null;
      entry: { id: number } | null;
      clearingAccountId: number | null;
    }
  | { check: "suspense"; paybillId: number; suspenseAccountId: number }
  | { check: "payout-holds"; payoutPublicId: string; merchantId: number; merchantName: string }
  | { check: "float"; floatAccountId: number | null };

/**
 * The records on both sides of a break (spec FIN-04): the source system's record and the ledger's.
 * A break is fixed at its source or by an adjustment, so these are links, never actions.
 */
export function breakLinks(row: BreakSides): { source: Link; ledger: Link } {
  if (row.check === "collections") {
    const day = `from=${row.day}&to=${row.day}`;
    return {
      source: row.payment
        ? {
            label: "Received payment",
            href: `/collections/payments/${encodeURIComponent(row.payment.publicId)}`,
          }
        : row.paybill
          ? {
              label: "Payments that day",
              href: `/collections/payments?paybill=${row.paybill.id}&${day}`,
            }
          : null,
      ledger: row.entry
        ? { label: "Ledger entry", href: entryHref(row.entry.id) }
        : row.clearingAccountId
          ? { label: "Clearing statement", href: `${statementHref(row.clearingAccountId)}?${day}` }
          : null,
    };
  }
  if (row.check === "suspense")
    return {
      source: { label: "Suspense queue", href: `/collections/suspense?paybill=${row.paybillId}` },
      ledger: { label: "Suspense statement", href: statementHref(row.suspenseAccountId) },
    };
  if (row.check === "payout-holds")
    return {
      source: { label: "Payout", href: `/payouts/list/${encodeURIComponent(row.payoutPublicId)}` },
      ledger: {
        label: "Merchant's holds",
        href: `/finance/holds?merchant=${row.merchantId}&merchant_name=${encodeURIComponent(row.merchantName)}`,
      },
    };
  return {
    // Float has no page of its own: the statement is the only place to look.
    source: null,
    ledger: row.floatAccountId
      ? { label: "Float statement", href: statementHref(row.floatAccountId) }
      : null,
  };
}

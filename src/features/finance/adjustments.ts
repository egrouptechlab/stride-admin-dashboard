/**
 * FIN-06 adjustments and reversals (spec FIN-06; contract → Adjustments and reversals), shared by
 * server and client: the balanced-entry editor's rules and the view models. The ledger is the
 * authority; these rules only let the form say what's wrong before anything is sent. Totals use
 * `bigint` on whole-unit strings, so nothing is rounded.
 */
import { formatMoney, parseWholeAmount } from "@/lib/money";
import type { StatusLooks } from "@/lib/status";

export const MIN_LINES = 2;
export const MAX_LINES = 20;
const MAX_AMOUNT = BigInt("9999999999999");
const ZERO = BigInt(0);

/** One editor line as typed: amounts are the text in the fields (`"12,500"` is fine). */
export interface DraftLine {
  accountId: number | null;
  debit: string;
  credit: string;
}

/** Field names match the BFF's, so its refusals land on the same fields. */
export interface AdjustmentDraft {
  currency: string;
  description: string;
  source_reference: string;
  lines: DraftLine[];
}

export interface AdjustmentBody {
  currency: string;
  description: string;
  source_reference: string;
  lines: ({ account_id: number; debit: string } | { account_id: number; credit: string })[];
}

/** A typed amount as a whole-unit string from 1 to the ledger's largest, or null. */
export function lineAmount(text: string): string | null {
  const value = parseWholeAmount(text, { min: BigInt(1) });
  return value !== null && BigInt(value) <= MAX_AMOUNT ? value : null;
}

/** Running totals over the amounts that can be read; `difference` is debits minus credits. */
export function entryTotals(lines: readonly Pick<DraftLine, "debit" | "credit">[]) {
  const sum = (side: "debit" | "credit") =>
    lines.reduce((total, line) => {
      const value = line[side].trim() ? lineAmount(line[side]) : null;
      return value === null ? total : total + BigInt(value);
    }, ZERO);
  const debit = sum("debit");
  const credit = sum("credit");
  return {
    debit: String(debit),
    credit: String(credit),
    difference: String(debit - credit),
    balanced: debit > ZERO && debit === credit,
  };
}

const blank = (text: string) => text.trim() === "";

/** Problems keyed by field (`lines.N.debit`, `lines.N.account_id`, `lines` …); empty when fine. */
export function adjustmentProblems(draft: AdjustmentDraft): Record<string, string> {
  const problems: Record<string, string> = {};
  if (!/^[A-Z]{3}$/.test(draft.currency)) problems.currency = "Choose a currency";
  const description = draft.description.trim();
  if (description.length < 3 || description.length > 255)
    problems.description = "Describe the correction in 3 to 255 characters";
  const reference = draft.source_reference.trim();
  if (reference.length < 3 || reference.length > 80)
    problems.source_reference = "Give the reference it corrects, 3 to 80 characters";

  if (draft.lines.length < MIN_LINES) problems.lines = "An entry needs at least two lines";
  else if (draft.lines.length > MAX_LINES)
    problems.lines = `An entry has at most ${MAX_LINES} lines`;

  const seen = new Map<number, number>();
  draft.lines.forEach((line, index) => {
    const at = `lines.${index}`;
    if (line.accountId === null) problems[`${at}.account_id`] = "Choose an account";
    else if (seen.has(line.accountId))
      problems[`${at}.account_id`] =
        `This account is already on line ${seen.get(line.accountId)! + 1}`;
    else seen.set(line.accountId, index);

    const hasDebit = !blank(line.debit);
    const hasCredit = !blank(line.credit);
    if (hasDebit && hasCredit) problems[`${at}.debit`] = "A line is a debit or a credit, not both";
    else if (!hasDebit && !hasCredit) problems[`${at}.debit`] = "Enter a debit or a credit";
    else if (hasDebit && lineAmount(line.debit) === null)
      problems[`${at}.debit`] = "Enter a whole amount of at least 1";
    else if (hasCredit && lineAmount(line.credit) === null)
      problems[`${at}.credit`] = "Enter a whole amount of at least 1";
  });

  if (!problems.lines) {
    const totals = entryTotals(draft.lines);
    if (totals.difference !== "0") {
      const gap = BigInt(totals.difference);
      problems.lines = `Debits and credits differ by ${formatMoney(gap < ZERO ? -gap : gap, draft.currency)}`;
    }
  }
  return problems;
}

/** The request body, or null while the editor has problems. */
export function adjustmentBody(draft: AdjustmentDraft): AdjustmentBody | null {
  if (Object.keys(adjustmentProblems(draft)).length) return null;
  return {
    currency: draft.currency,
    description: draft.description.trim(),
    source_reference: draft.source_reference.trim(),
    lines: draft.lines.map((line) =>
      blank(line.credit)
        ? { account_id: line.accountId!, debit: lineAmount(line.debit)! }
        : { account_id: line.accountId!, credit: lineAmount(line.credit)! }
    ),
  };
}

/** One page of a list. */
export interface Page<T> {
  items: T[];
  page: number;
  pageSize: number;
  totalItems: number;
  totalPages: number;
}

// View models, from finance-service's `/ops/adjustments` (contract → Adjustments and reversals).
// Amounts are Finance's exact decimal strings; staff are named only by id, as on the other queues.

/** An account on a line, as it stands now: what the posting will change, and whether it's frozen. */
export interface AdjustmentAccount {
  id: number;
  name: string;
  accountType: string;
  balance: string | null;
  status: string | null;
}

/** A user Finance knows by id: "You" for the signed-in user, otherwise "Ops user #id". */
export interface StaffRef {
  id: number;
  name: string;
}

export interface AdjustmentRow {
  /** Finance's public id (a UUID). */
  id: string;
  reference: string;
  status: string;
  currency: string;
  totalAmount: string;
  description: string;
  sourceReference: string;
  /** Set when this adjustment reverses a posted entry. */
  reversesEntryId: number | null;
  /** A provider returned a confirmed payout; {@link sourceReference} is the payout's id. */
  payoutReturn: boolean;
  lineCount: number;
  requestedBy: StaffRef;
  createdAt: string;
  decidedBy: StaffRef | null;
  decidedAt: string | null;
  decisionReason: string | null;
  ledgerEntryId: number | null;
  updatedAt: string;
}

export interface Adjustment extends Omit<AdjustmentRow, "lineCount"> {
  lines: { account: AdjustmentAccount; debit: string; credit: string }[];
  /** The signed-in user may approve or reject it: it's waiting and someone else prepared it. */
  canDecide: boolean;
  cannotDecideReason: string | null;
}

export type AdjustmentStatus = "PENDING_APPROVAL" | "POSTED" | "REJECTED";
export const ADJUSTMENT_STATUSES: readonly AdjustmentStatus[] = [
  "PENDING_APPROVAL",
  "POSTED",
  "REJECTED",
];

export interface AdjustmentQuery {
  page?: number;
  pageSize?: number;
  status?: AdjustmentStatus;
  fromDay?: string;
  toDay?: string;
}

export interface AdjustmentPage extends Page<AdjustmentRow> {
  /** Per status, over what Finance returns (up to 200 each). */
  totals: Record<string, number>;
}

/** The Reversals tab's query: REVERSAL entries, newest first. */
export interface EntryQuery {
  page?: number;
  pageSize?: number;
  fromDay?: string;
  toDay?: string;
}

/**
 * The entry types finance-service reverses. The rest belong to flows that keep their own records
 * (receipts, payout holds) and are corrected there, or with an adjustment.
 */
export const REVERSIBLE_ENTRY_TYPES: ReadonlySet<string> = new Set([
  "ADJUSTMENT",
  "FLOAT_FUNDING",
  "FLOAT_WITHDRAWAL",
  "COLLECTION_SETTLEMENT",
]);

export const ADJUSTMENT_LOOKS: StatusLooks = {
  PENDING_APPROVAL: { label: "Waiting for approval", tone: "warning" },
  POSTED: { label: "Posted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};

/** A short label for a UUID id, e.g. ADJ-3F2A9C10. */
export const adjustmentLabel = (id: string) => `ADJ-${id.slice(0, 8).toUpperCase()}`;
export const adjustmentHref = (id: string) => `/finance/adjustments/${id}`;
export const NEW_ADJUSTMENT_HREF = "/finance/adjustments/new";

/** Finance's refusals in plain words; codes with their own useful message keep Finance's words. */
const REFUSALS: Record<string, string> = {
  SAME_ACTOR: "You prepared this adjustment; another person in Finance must approve it",
  ADJUSTMENT_NOT_PENDING: "This adjustment was already decided. Refresh to see it",
  INSUFFICIENT_BALANCE: "Posting it would take an account below zero",
  LEDGER_ACCOUNT_INACTIVE: "An account on it is frozen",
  POSTING_PERIOD_CLOSED: "The accounting period is closed",
  CONFLICTING_REPLAY: "This submission was already used for a different adjustment",
  CONCURRENT_LEDGER_UPDATE: "An account changed while posting. Try again",
};

export function adjustmentRefusalMessage(code: string | undefined, fallback: string): string {
  const words = code ? REFUSALS[code] : undefined;
  if (words) return `${words} (${code})`;
  return code ? `${fallback} (${code})` : fallback;
}

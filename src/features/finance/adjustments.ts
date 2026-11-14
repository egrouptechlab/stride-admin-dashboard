/**
 * FIN-06 adjustments and reversals (spec FIN-06; contract → Adjustments and reversals), shared by
 * server and client: the balanced-entry editor's rules and the view models. The ledger is the
 * authority; these rules only let the form say what's wrong before anything is sent. Totals use
 * `bigint` on whole-unit strings, so nothing is rounded.
 */
import type { SortState } from "@/components/data-table/sorting";
import { formatMoney, parseWholeAmount } from "@/lib/money";
import type { StatusLooks } from "@/lib/status";
import type { Page } from "./model";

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

/** A reversal posts the entry's mirror image: every debit becomes a credit and back. */
export function mirrorLines<T extends { debit: string; credit: string }>(lines: readonly T[]): T[] {
  return lines.map((line) => ({ ...line, debit: line.credit, credit: line.debit }));
}

// View models (contract → Adjustments and reversals).

export interface AdjustmentAccount {
  id: number;
  name: string;
  accountType: string;
  balance: string;
  status: string;
}

export interface AdjustmentRow {
  id: number;
  status: string;
  currency: string;
  totalAmount: string;
  description: string;
  sourceReference: string;
  lineCount: number;
  requestedBy: { id: number; name: string };
  createdAt: string;
  decidedBy: { id: number; name: string } | null;
  decidedAt: string | null;
  decisionReason: string | null;
  ledgerEntryId: number | null;
  updatedAt: string;
}

export interface Adjustment extends Omit<AdjustmentRow, "lineCount"> {
  lines: { account: AdjustmentAccount; debit: string; credit: string }[];
  canDecide: boolean;
  cannotDecideReason: string | null;
}

export type AdjustmentStatus = "PENDING_APPROVAL" | "POSTED" | "REJECTED";

export interface AdjustmentQuery {
  page?: number;
  pageSize?: number;
  status?: AdjustmentStatus;
  fromDay?: string;
  toDay?: string;
}

export interface AdjustmentPage extends Page<AdjustmentRow> {
  /** Per status, over the whole list. */
  totals: Record<string, number>;
}

/** A reversal (or adjustment) entry in the Reversals tab. */
export interface EntryRow {
  id: number;
  entryType: string;
  currency: string;
  totalAmount: string;
  description: string;
  sourceReference: string;
  reversesEntryId: number | null;
  createdBy: { kind: "SERVICE" | "STAFF"; id?: number; name: string };
  createdAt: string;
}

export interface EntryQuery {
  page?: number;
  pageSize?: number;
  fromDay?: string;
  toDay?: string;
  sort?: SortState;
}

export const ADJUSTMENT_LOOKS: StatusLooks = {
  PENDING_APPROVAL: { label: "Waiting for approval", tone: "warning" },
  POSTED: { label: "Posted", tone: "success" },
  REJECTED: { label: "Rejected", tone: "neutral" },
};

export const adjustmentHref = (id: number) => `/finance/adjustments/${id}`;
export const NEW_ADJUSTMENT_HREF = "/finance/adjustments/new";

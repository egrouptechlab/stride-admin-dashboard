/**
 * FIN-07 float funding and sweeps (spec FIN-07; contract → Float funding and sweeps), shared by
 * server and client: the two lines each guided form will post, the amount rules, and the view
 * models. These entries record transfers made at the bank or provider; the portal moves no money.
 */
import { parseWholeAmount } from "@/lib/money";
import { ACCOUNT_TYPE_LABELS } from "./model";

const MAX_AMOUNT = BigInt("9999999999999");

export type FloatAction = "FUND" | "START_SWEEP" | "COMPLETE_SWEEP";

export interface PlannedLine {
  account: string;
  debit: string;
  credit: string;
}

/** A typed amount as a whole-unit string from 1 to the ledger's largest, or null. */
function wholeAmount(text: string): string | null {
  const value = parseWholeAmount(text, { min: BigInt(1) });
  return value !== null && BigInt(value) <= MAX_AMOUNT ? value : null;
}

/**
 * Why an amount can't be sent, or null when it can. `max` caps a sweep's completion at what was
 * sent: less may land (a bank charge), never more.
 */
export function floatAmountProblem(text: string, max?: string): string | null {
  const value = wholeAmount(text);
  if (value === null) return "Enter a whole amount of at least 1";
  if (max !== undefined && BigInt(value) > BigInt(max))
    return "That's more than was sent; enter what arrived";
  return null;
}

/** What stays in transit when `landed` arrived of `sent`, or null while `landed` isn't readable. */
export function sweepShortfall(sent: string, landed: string): string | null {
  const value = wholeAmount(landed);
  return value === null ? null : String(BigInt(sent) - BigInt(value));
}

/**
 * The two lines a form will post, debit first (spec FIN-07), for showing before anyone confirms;
 * empty until the amount can be read. The ledger posts them; this only describes them.
 */
export function plannedLines(
  action: FloatAction,
  input: { floatAccount?: string; clearingAccount?: string; amount: string }
): PlannedLine[] {
  const amount = wholeAmount(input.amount);
  if (amount === null) return [];
  const debit = (account: string) => ({ account, debit: amount, credit: "0" });
  const credit = (account: string) => ({ account, debit: "0", credit: amount });
  const inTransit = ACCOUNT_TYPE_LABELS.FLOAT_IN_TRANSIT;
  if (action === "FUND")
    return [debit(input.floatAccount ?? ""), credit(ACCOUNT_TYPE_LABELS.FLOAT_FUNDING)];
  if (action === "START_SWEEP") return [debit(inTransit), credit(input.clearingAccount ?? "")];
  return [debit(input.floatAccount ?? ""), credit(inTransit)];
}

// View models.

export interface FloatAccount {
  ledgerAccountId: number;
  fundingAccount: { id: number; name: string; identifierMasked: string };
  currency: string;
  balance: string;
  status: string;
}

export interface ClearingAccount {
  ledgerAccountId: number;
  paybill: { id: number; shortcode: string; name: string };
  currency: string;
  balance: string;
  status: string;
}

export interface InTransit {
  ledgerAccountId: number;
  currency: string;
  balance: string;
  /** What open sweeps account for. */
  openAmount: string;
  oldestOpenSince: string | null;
  /** Balance − open amount: money no open sweep explains, e.g. a shortfall. */
  leftOver: string;
  leftOverSince: string | null;
}

export interface Sweep {
  id: number;
  status: string;
  currency: string;
  amount: string;
  landedAmount: string | null;
  shortfall: string | null;
  reference: string;
  description: string;
  paybill: { id: number; shortcode: string; name: string };
  floatAccount: { id: number; name: string } | null;
  startEntryId: number;
  completionEntryId: number | null;
  startedBy: { id: number; name: string };
  startedAt: string;
  completedBy: { id: number; name: string } | null;
  completedAt: string | null;
}

export interface FloatPosition {
  floatAccounts: FloatAccount[];
  clearingAccounts: ClearingAccount[];
  inTransit: InTransit[];
  openSweeps: Sweep[];
}

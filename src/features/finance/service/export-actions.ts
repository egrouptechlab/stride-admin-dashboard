"use server";
/**
 * The finance lists' rows as CSV: every page the list's filters match, not just the one on screen.
 * Each read goes through the list's own loader, which checks the viewer and reads the filters.
 */
import type { ExportResult } from "@/components/ui/export-button";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { formatDateTime, formatEatDate } from "@/lib/time";
import {
  loadAccountsAction,
  loadEntriesAction,
  loadFindingsAction,
  loadHoldsAction,
  loadMerchantBalancesAction,
  loadStatementAction,
  loadWalletPaymentsAction,
  loadWalletSummaryAction,
  type ReportReply,
} from "./actions";
import { financeReportsApi } from "./api";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPE_PURPOSES,
  ENTRY_TYPE_LABELS,
  FORWARD_LOOKS,
  HOLD_KIND_LABELS,
  HOLD_LOOKS,
  OWNER_TYPE_LABELS,
  RULE_LABELS,
  createdByText,
  isZeroAmount,
  normalSideLabel,
  type AccountRow,
  type AccountsQuery,
  type BalancesQuery,
  type EntriesQuery,
  type EntryRow,
  type FindingRow,
  type FindingsQuery,
  type HoldRow,
  type HoldsQuery,
  type MerchantBalanceRow,
  type ReportPage,
  type StatementLine,
  type StatementQuery,
  type WalletPaymentRow,
  type WalletPaymentsQuery,
  type WalletSummaryQuery,
  type WalletSummaryRow,
} from "./model";
import { DESTINATION_TYPE_LABELS, PLATFORM_STATUS_LABELS } from "../platform-payments";
import { WALLET_STATUS } from "../wallets/model";
import {
  csvReply,
  EXPORT_PAGE_SIZE,
  everyRow,
  mayExport,
  refusal,
  type ExportColumn,
  type PageRead,
} from "./export-rows";

type Counted<T> = { records: T[]; totalRecords: number };

/** A loader's page as the paging step reads it; `pick` finds the page inside the loader's data. */
function recordsOf<T, D>(reply: ReportReply<D>, pick: (data: D) => Counted<T>): PageRead<T> {
  if (!reply.success) return { success: false, message: reply.message };
  const { records, totalRecords } = pick(reply.data);
  return { success: true, records, totalRecords };
}

const labelOf = (labels: Record<string, string>, code: string | null | undefined) =>
  code ? (labels[code] ?? code) : null;
const money = (amount: string | null | undefined, currency: string) =>
  amount == null ? null : currency ? formatMoney(amount, currency) : amount;
const time = (value: string | null | undefined) => (value ? formatDateTime(value) : null);
const refOf = (reference: string | number | null | undefined) =>
  reference === null || reference === undefined || reference === "" ? null : `#${reference}`;
/** A name with its reference in brackets, as the table shows the pair. */
const nameWithRef = (
  name: string | null | undefined,
  reference: string | number | null | undefined
) => (name ? [name, refOf(reference)].filter(Boolean).join(" ") : refOf(reference));

const ACCOUNT_COLUMNS: ExportColumn<AccountRow>[] = [
  { label: "Account", value: (row) => row.accountName },
  { label: "Account ID", value: (row) => refOf(row.accountId) },
  { label: "Type", value: (row) => labelOf(ACCOUNT_TYPE_LABELS, row.accountType) },
  { label: "Purpose", value: (row) => ACCOUNT_TYPE_PURPOSES[row.accountType] ?? null },
  { label: "Owner", value: (row) => labelOf(OWNER_TYPE_LABELS, row.ownerType) },
  { label: "Owner reference", value: (row) => nameWithRef(row.ownerName, row.ownerRef) },
  { label: "Currency", value: (row) => row.currency },
  { label: "Normal side", value: (row) => normalSideLabel(row.balanceIncreasesOn) },
  { label: "Balance", value: (row) => money(row.balance, row.currency) },
  { label: "Entries", value: (row) => row.entryCount },
  { label: "Last entry", value: (row) => time(row.lastEntryAt) },
  { label: "May go negative", value: (row) => (row.allowNegative ? "Yes" : "No") },
  { label: "Status", value: (row) => statusLook(ACCOUNT_LOOKS, row.status).label },
  { label: "Last updated", value: (row) => time(row.updatedAt) },
];

export async function exportAccountsAction(query: AccountsQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("ledger accounts");
  const gathered = await everyRow("ledger accounts", (page) =>
    loadAccountsAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      recordsOf(reply, (data: ReportPage<AccountRow>) => data)
    )
  );
  return csvReply("ledger-accounts", ACCOUNT_COLUMNS, gathered);
}

function statementColumns(currency: string): ExportColumn<StatementLine>[] {
  const side = (amount: string) => (isZeroAmount(amount) ? null : money(amount, currency));
  return [
    { label: "Posted", value: (row) => time(row.postedAt) },
    {
      label: "Business date",
      value: (row) => (row.businessDate ? formatEatDate(row.businessDate) : null),
    },
    { label: "Entry", value: (row) => refOf(row.journalEntryId && `JE-${row.journalEntryId}`) },
    { label: "Type", value: (row) => labelOf(ENTRY_TYPE_LABELS, row.entryType) },
    { label: "Source system", value: (row) => row.sourceSystem },
    { label: "Source reference", value: (row) => row.sourceReference },
    { label: "Debit", value: (row) => side(row.debit) },
    { label: "Credit", value: (row) => side(row.credit) },
    { label: "Balance after", value: (row) => money(row.balanceAfter, currency) },
  ];
}

export async function exportStatementAction(query: StatementQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("statements");
  // The account comes with every page; its currency sets how the amounts read.
  let currency = "";
  const gathered = await everyRow("statement lines", (page) =>
    loadStatementAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) => {
      if (reply.success) currency = reply.data.account.currency;
      return recordsOf(reply, (data) => data.lines);
    })
  );
  return csvReply("account-statement", statementColumns(currency), gathered);
}

const ENTRY_COLUMNS: ExportColumn<EntryRow>[] = [
  {
    label: "Journal entry",
    value: (row) => refOf(row.journalEntryId && `JE-${row.journalEntryId}`),
  },
  { label: "Entry type", value: (row) => labelOf(ENTRY_TYPE_LABELS, row.entryType) },
  { label: "Reverses", value: (row) => refOf(row.reversesEntryId && `JE-${row.reversesEntryId}`) },
  { label: "Source system", value: (row) => row.sourceSystem },
  { label: "Source reference", value: (row) => row.sourceReference },
  { label: "Currency", value: (row) => row.currency },
  { label: "Amount", value: (row) => money(row.totalAmount, row.currency) },
  { label: "Description", value: (row) => row.description },
  { label: "Posted by", value: (row) => (row.createdBy ? createdByText(row.createdBy) : null) },
  { label: "Posting key", value: (row) => row.postingKey },
  { label: "Posted", value: (row) => time(row.postedAt) },
];

export async function exportEntriesAction(query: EntriesQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("journal entries");
  const gathered = await everyRow("journal entries", (page) =>
    loadEntriesAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      recordsOf(reply, (data: ReportPage<EntryRow>) => data)
    )
  );
  return csvReply("journal-entries", ENTRY_COLUMNS, gathered);
}

const HOLD_COLUMNS: ExportColumn<HoldRow>[] = [
  { label: "Hold", value: (row) => `H-${row.payoutHoldId}` },
  { label: "Kind", value: (row) => labelOf(HOLD_KIND_LABELS, row.holdKind) },
  { label: "Payout ID", value: (row) => row.payoutPublicId },
  { label: "Receipt ID", value: (row) => row.receiptId },
  { label: "Suspense case", value: (row) => refOf(row.caseId) },
  { label: "Merchant", value: (row) => nameWithRef(row.merchantName, row.organisationId) },
  { label: "Paid from", value: (row) => nameWithRef(row.payoutAccountName, row.payoutAccountId) },
  { label: "Refund paybill", value: (row) => row.paybillShortcode },
  { label: "Amount", value: (row) => money(row.amount, row.currency) },
  { label: "Currency", value: (row) => row.currency },
  { label: "Status", value: (row) => statusLook(HOLD_LOOKS, row.status).label },
  {
    label: "Forward to payout",
    value: (row) => (row.forwardStatus ? statusLook(FORWARD_LOOKS, row.forwardStatus).label : null),
  },
  { label: "Forward tries", value: (row) => row.forwardTries },
  { label: "Held since", value: (row) => time(row.createdAt) },
  { label: "Closed", value: (row) => time(row.closedAt) },
];

export async function exportHoldsAction(query: HoldsQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView, PERMISSIONS.payoutView]))) return refusal("holds");
  const gathered = await everyRow("holds", (page) =>
    loadHoldsAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      recordsOf(reply, (data) => data.page)
    )
  );
  return csvReply("holds", HOLD_COLUMNS, gathered);
}

const merchantOf = (row: MerchantBalanceRow) => row.merchantName?.trim() || "Name unavailable";

const BALANCE_COLUMNS: ExportColumn<MerchantBalanceRow>[] = [
  { label: "Merchant", value: merchantOf },
  { label: "Currency", value: (row) => row.currency },
  { label: "Available", value: (row) => money(row.available, row.currency) },
  { label: "Reserved", value: (row) => money(row.reserved, row.currency) },
  { label: "Total", value: (row) => money(row.total, row.currency) },
  { label: "Active holds", value: (row) => row.activeHoldCount },
  {
    label: "Held amount",
    value: (row) => (row.activeHoldCount ? money(row.activeHoldAmount, row.currency) : null),
  },
  { label: "Status", value: (row) => statusLook(ACCOUNT_LOOKS, row.status).label },
  { label: "Last updated", value: (row) => time(row.updatedAt) },
];

export async function exportBalancesAction(query: BalancesQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView, PERMISSIONS.payoutView])))
    return refusal("merchant balances");
  const gathered = await everyRow("merchant balances", (page) =>
    loadMerchantBalancesAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      recordsOf(reply, (data) => data.page)
    )
  );
  return csvReply("merchant-balances", BALANCE_COLUMNS, gathered);
}

/** Account names and types from the float position; empty when it can't be read. */
async function heldAccounts() {
  try {
    const read = await (await financeReportsApi()).float();
    if (!read.ok)
      return new Map<number, { accountName: string; accountType: string; currency: string }>();
    return new Map(
      [...read.data.floatAccounts, ...read.data.clearingAccounts].map(({ account }) => [
        account.accountId,
        account,
      ])
    );
  } catch {
    return new Map<number, { accountName: string; accountType: string; currency: string }>();
  }
}

export async function exportFindingsAction(query: FindingsQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("reconcile findings");
  const [accounts, gathered] = await Promise.all([
    heldAccounts(),
    everyRow("reconcile findings", (page) =>
      loadFindingsAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
        recordsOf(reply, (data: ReportPage<FindingRow>) => data)
      )
    ),
  ]);
  const currencyOf = (row: FindingRow) => accounts.get(row.accountId)?.currency ?? "";
  const columns: ExportColumn<FindingRow>[] = [
    { label: "Finding", value: (row) => `F-${row.findingId}` },
    { label: "Rule", value: (row) => RULE_LABELS[row.rule]?.label ?? row.rule },
    {
      label: "Account",
      value: (row) => accounts.get(row.accountId)?.accountName ?? `Account #${row.accountId}`,
    },
    {
      label: "Account type",
      value: (row) => {
        const account = accounts.get(row.accountId);
        return account ? labelOf(ACCOUNT_TYPE_LABELS, account.accountType) : null;
      },
    },
    {
      label: "Provider says",
      value: (row) =>
        row.providerBalance === null ? "Not reported" : money(row.providerBalance, currencyOf(row)),
    },
    { label: "Ledger says", value: (row) => money(row.ledgerBalance, currencyOf(row)) },
    { label: "Difference", value: (row) => money(row.difference, currencyOf(row)) },
    { label: "Provider balance at", value: (row) => time(row.providerBalanceAt) },
    { label: "First seen", value: (row) => time(row.firstSeenAt) },
    { label: "Last seen", value: (row) => time(row.lastSeenAt) },
    { label: "Resolved", value: (row) => time(row.resolvedAt) },
  ];
  return csvReply("reconcile-findings", columns, gathered);
}

const WALLET_SUMMARY_COLUMNS: ExportColumn<WalletSummaryRow>[] = [
  { label: "Wallet", value: (row) => row.displayName },
  { label: "Wallet ID", value: (row) => row.walletId },
  { label: "Department", value: (row) => row.ownerId },
  { label: "Purpose", value: (row) => row.purposeCode },
  { label: "Currency", value: (row) => row.currency },
  { label: "Status", value: (row) => WALLET_STATUS[row.status]?.label ?? row.status },
  { label: "Available now", value: (row) => money(row.available, row.currency) },
  { label: "Reserved now", value: (row) => money(row.reserved, row.currency) },
  { label: "Allocated", value: (row) => money(row.allocated, row.currency) },
  { label: "Returned", value: (row) => money(row.returned, row.currency) },
  { label: "Spent", value: (row) => money(row.captured, row.currency) },
  { label: "Provider fees", value: (row) => money(row.fees, row.currency) },
  { label: "Released", value: (row) => money(row.released, row.currency) },
  {
    label: "Balance check",
    value: (row) => (row.balanceMatchesMovements ? "Agrees" : "Doesn't agree"),
  },
];

export async function exportWalletSummaryAction(query: WalletSummaryQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("wallet reports");
  const gathered = await everyRow("wallets", (page) =>
    loadWalletSummaryAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      recordsOf(reply, (data) => data.wallets)
    )
  );
  return csvReply("wallet-summary", WALLET_SUMMARY_COLUMNS, gathered);
}

const WALLET_PAYMENT_COLUMNS: ExportColumn<WalletPaymentRow>[] = [
  { label: "Proposed", value: (row) => time(row.proposedAt) },
  { label: "Payment ID", value: (row) => row.paymentId },
  { label: "Wallet", value: (row) => row.displayName },
  { label: "Wallet ID", value: (row) => row.walletId },
  { label: "Department", value: (row) => row.ownerId },
  { label: "Payee", value: (row) => row.payeeName },
  { label: "Paid to", value: (row) => labelOf(DESTINATION_TYPE_LABELS, row.destinationType) },
  { label: "Reference", value: (row) => row.reference },
  { label: "Currency", value: (row) => row.currency },
  { label: "Amount", value: (row) => money(row.amount, row.currency) },
  { label: "Provider fee", value: (row) => money(row.fee, row.currency) },
  { label: "Total from budget", value: (row) => money(row.totalDebit, row.currency) },
  { label: "Status", value: (row) => labelOf(PLATFORM_STATUS_LABELS, row.status) },
  { label: "Failure code", value: (row) => row.failureCode },
  { label: "Proposed by", value: (row) => refOf(row.proposedBy) },
  { label: "Approved by", value: (row) => refOf(row.approvedBy) },
  { label: "Payout ID", value: (row) => row.payoutId },
];

export async function exportWalletPaymentsAction(
  query: WalletPaymentsQuery
): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("wallet reports");
  const gathered = await everyRow("wallet payments", (page) =>
    loadWalletPaymentsAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      recordsOf(reply, (data) => data.payments)
    )
  );
  return csvReply("wallet-payments", WALLET_PAYMENT_COLUMNS, gathered);
}

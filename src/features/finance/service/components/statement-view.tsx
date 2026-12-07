"use client";
import { ArrowDownToLine, ArrowUpFromLine, ListOrdered } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { ListStats } from "@/components/data-table/list-stats";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Identifier } from "@/components/ui/identifier";
import { RecordHeadline } from "@/components/ui/record-headline";
import { formatMoney } from "@/lib/money";
import { formatEatDate } from "@/lib/time";
import { loadStatementAction } from "../actions";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  isZeroAmount,
  label,
  OWNER_TYPE_LABELS,
  type AccountStatement,
  type ServiceError,
  type StatementLine,
  type StatementQuery,
} from "../model";
import { Amount, EntryLink, ReportProblem, showTime, Status } from "./cells";
import { RefreshAction, useReportList } from "./parts";

function columnsFor(currency: string): DataColumn<StatementLine>[] {
  const side = (amount: string) =>
    isZeroAmount(amount) ? (
      <span className="text-psp-faint">—</span>
    ) : (
      <Amount amount={amount} currency={currency} />
    );
  return [
    {
      id: "posted",
      header: "Posted",
      cell: (row) => (
        <span className="flex flex-col whitespace-nowrap">
          <span>{showTime(row.postedAt)}</span>
          {row.businessDate && (
            <span className="text-note text-psp-muted">
              Business date {formatEatDate(row.businessDate)}
            </span>
          )}
        </span>
      ),
    },
    { id: "entry", header: "Entry", cell: (row) => <EntryLink id={row.journalEntryId} /> },
    {
      id: "type",
      header: "Type",
      cell: (row) => label(ENTRY_TYPE_LABELS, row.entryType),
    },
    {
      id: "source",
      header: "Source",
      cell: (row) => (
        <span className="flex flex-col gap-0.5">
          <span className="text-note text-psp-muted">{row.sourceSystem ?? "—"}</span>
          {row.sourceReference && <Identifier value={row.sourceReference} />}
        </span>
      ),
    },
    { id: "debit", header: "Debit", className: "text-right", cell: (row) => side(row.debit) },
    { id: "credit", header: "Credit", className: "text-right", cell: (row) => side(row.credit) },
    {
      id: "balance",
      header: "Balance after",
      className: "text-right",
      cell: (row) => <Amount amount={row.balanceAfter} currency={currency} strong />,
    },
  ];
}

/**
 * One ledger account's statement for a period of EAT days: the balance before it and at its
 * end (the service's, whatever page is shown), and the lines in the order they changed it.
 */
export function StatementView({
  initial,
  initialError,
  initialQuery,
}: {
  initial: AccountStatement;
  initialError: ServiceError | null;
  initialQuery: StatementQuery;
}) {
  const list = useReportList(initialQuery, initial, initialError, loadStatementAction);
  const { query } = list;
  // The account never goes away once loaded; a failed reload keeps the last good statement.
  const data = list.data ?? initial;
  const { account } = data;
  const columns = columnsFor(account.currency);

  return (
    <div className="flex flex-col gap-5">
      <RecordHeadline
        kind={label(ACCOUNT_TYPE_LABELS, account.accountType)}
        reference={account.accountName}
        amount={formatMoney(account.balance, account.currency).replace(`${account.currency} `, "")}
        currency={account.currency}
        status={<Status looks={ACCOUNT_LOOKS} value={account.status} />}
        message="Balance now"
        facts={[
          { label: "Account", value: `#${account.accountId}`, mono: true },
          { label: "Owner", value: label(OWNER_TYPE_LABELS, account.ownerType) },
          { label: "Owner ref", value: account.ownerRef ?? "—", mono: true },
          { label: "Grows by", value: account.balanceIncreasesOn === "DEBIT" ? "Debit" : "Credit" },
          { label: "May go negative", value: account.allowNegative ? "Yes" : "No" },
          { label: "Updated", value: showTime(account.updatedAt) },
        ]}
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DateRangePicker
          compact
          value={{ from: query.fromDay, to: query.toDay }}
          hint="posted on, East Africa Time"
          maxDays={366}
          busy={list.pending}
          onChange={(range) =>
            range.from && range.to && list.update({ fromDay: range.from, toDay: range.to })
          }
        />
        <RefreshAction onClick={() => list.load(query)} busy={list.pending} />
      </div>

      {list.error && <ReportProblem error={list.error} onRetry={() => list.load(query)} />}

      <ListStats
        items={[
          {
            icon: ArrowDownToLine,
            label: "Opening balance",
            value: formatMoney(data.openingBalance, account.currency),
            note: `Before ${showTime(data.from)}`,
            tone: "neutral",
          },
          {
            icon: ArrowUpFromLine,
            label: "Closing balance",
            value: formatMoney(data.closingBalance, account.currency),
            note: `At ${showTime(data.to)}`,
          },
          {
            icon: ListOrdered,
            label: "Lines in the period",
            value: data.lines.totalRecords,
            tone: "neutral",
            note: "Oldest first",
          },
        ]}
      />

      <section aria-label="Statement lines" className="overflow-hidden rounded-xl surface-paper">
        <DataTable
          framed={false}
          look="modern"
          label="Statement lines"
          columns={columns}
          rows={data.lines.records}
          getRowId={(row) => row.journalLineId}
          loading={list.pending && !data}
          openButton={false}
          empty={{
            title: "Nothing posted in this period",
            body: "Choose a longer period to see earlier lines.",
          }}
        />
        <div className="border-t border-psp-divider px-5">
          <Pagination
            layout="centered"
            page={query.page}
            pageSize={query.pageSize as PageSize}
            totalItems={data.lines.totalRecords}
            onPageChange={(page) => list.load({ ...query, page })}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint="In the order they changed the balance"
          />
        </div>
      </section>
    </div>
  );
}

"use client";
import { useState } from "react";
import { ArrowDownToLine, ArrowUpFromLine, ListOrdered } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { formatCount } from "@/features/collections/service/model";
import { cn } from "@/lib/utils";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { ExportButton } from "@/components/ui/export-button";
import { Identifier } from "@/components/ui/identifier";
import { RecordHeadline } from "@/components/ui/record-headline";
import { formatMoney } from "@/lib/money";
import { eatToday, formatEatDate } from "@/lib/time";
import { loadStatementAction } from "../actions";
import { exportStatementAction } from "../export-actions";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  isZeroAmount,
  label,
  MAX_PERIOD_DAYS,
  OWNER_TYPE_LABELS,
  type AccountStatement,
  type ServiceError,
  type StatementLine,
  type StatementQuery,
} from "../model";
import { Amount, EntryLink, Plain, ReportProblem, showTime, Status, TimeCell } from "./cells";
import { useReportList } from "./parts";

function columnsFor(currency: string): DataColumn<StatementLine>[] {
  const side = (amount: string) =>
    isZeroAmount(amount) ? (
      <span className="text-psp-faint">—</span>
    ) : (
      <Amount amount={amount} currency={currency} />
    );
  return [
    { id: "posted", header: "Posted", cell: (row) => <TimeCell value={row.postedAt} /> },
    {
      id: "businessDate",
      header: "Business date",
      cell: (row) => <Plain value={row.businessDate ? formatEatDate(row.businessDate) : null} />,
    },
    { id: "entry", header: "Entry", cell: (row) => <EntryLink id={row.journalEntryId} /> },
    {
      id: "type",
      header: "Type",
      cell: (row) => <Plain value={label(ENTRY_TYPE_LABELS, row.entryType)} />,
    },
    {
      id: "system",
      header: "Source system",
      cell: (row) => <Plain value={row.sourceSystem} />,
    },
    {
      id: "reference",
      header: "Source reference",
      cell: (row) =>
        row.sourceReference ? <Identifier value={row.sourceReference} /> : <Plain value={null} />,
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
  canExport,
}: {
  initial: AccountStatement;
  initialError: ServiceError | null;
  initialQuery: StatementQuery;
  canExport: boolean;
}) {
  const list = useReportList(initialQuery, initial, initialError, loadStatementAction);
  const { query } = list;
  // The account never goes away once loaded; a failed reload keeps the last good statement.
  const data = list.data ?? initial;
  const { account } = data;
  const columns = columnsFor(account.currency);
  const [today] = useState(() => eatToday());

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
          { label: "Last updated", value: showTime(account.updatedAt) },
        ]}
      />

      <ListPeriodBar
        range={{ fromDay: query.fromDay, toDay: query.toDay }}
        today={today}
        onChange={(range) => list.update(range)}
        onRefresh={() => list.load(query)}
        busy={list.pending}
        all=""
        allowAll={false}
        caption="Live from the ledger · EAT days, by when each line was posted"
        hint="posted on, East Africa Time"
        maxDays={MAX_PERIOD_DAYS}
      />

      <PeriodStatement
        compact
        label="Statement figures"
        figures={[
          {
            id: "opening",
            icon: ArrowDownToLine,
            hue: "grey",
            label: "Opening balance",
            value: formatMoney(data.openingBalance, account.currency),
            note: `Before ${showTime(data.from)}`,
          },
          {
            id: "closing",
            icon: ArrowUpFromLine,
            hue: "blue",
            label: "Closing balance",
            value: formatMoney(data.closingBalance, account.currency),
            note: `At ${showTime(data.to)}`,
          },
          {
            id: "lines",
            icon: ListOrdered,
            hue: "violet",
            label: "Lines",
            value: formatCount(data.lines.totalRecords),
          },
        ]}
      />

      {list.error && <ReportProblem error={list.error} onRetry={() => list.load(query)} />}

      <div className="flex justify-end">
        <ExportButton
          exportAction={() => exportStatementAction(query)}
          disabled={!canExport}
          iconOnly
        />
      </div>

      <section
        aria-label="Statement lines"
        aria-busy={list.pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          list.pending && "opacity-60"
        )}
      >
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
        <div className="border-t border-psp-divider px-5 py-3">
          <Pagination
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

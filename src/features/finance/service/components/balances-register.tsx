"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CircleCheck, Lock, Snowflake, Wallet } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { formatCount } from "@/features/collections/service/model";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { ExportButton } from "@/components/ui/export-button";
import { loadMerchantBalancesAction } from "../actions";
import { exportBalancesAction } from "../export-actions";
import {
  ACCOUNT_LOOKS,
  holdsHref,
  statementHref,
  type BalancesQuery,
  type MerchantBalanceRow,
  type MerchantBalancesReport,
  type ServiceError,
} from "../model";
import { amountsTile } from "./figures";
import { Amount, Plain, ReportProblem, Status, TimeCell } from "./cells";
import { FinanceList, RefreshAction, useReportList } from "./parts";

const merchantOf = (row: MerchantBalanceRow) => row.merchantName?.trim() || "Name unavailable";

const columns: DataColumn<MerchantBalanceRow>[] = [
  {
    id: "organisation",
    header: "Merchant",
    sortValue: (row) => row.merchantName,
    pinned: true,
    cell: (row) => <span className="font-semibold text-psp-ink">{merchantOf(row)}</span>,
  },
  {
    id: "currency",
    header: "Currency",
    cell: (row) => <Plain value={row.currency} mono />,
  },
  {
    id: "available",
    header: "Available",
    sortValue: (row) => Number(row.available),
    className: "text-right",
    cell: (row) => <Amount amount={row.available} currency={row.currency} strong problem />,
  },
  {
    id: "reserved",
    header: "Reserved",
    className: "text-right",
    cell: (row) => <Amount amount={row.reserved} currency={row.currency} />,
  },
  {
    id: "total",
    header: "Total",
    sortValue: (row) => Number(row.total),
    className: "text-right",
    cell: (row) => <Amount amount={row.total} currency={row.currency} />,
  },
  {
    id: "holds",
    header: "Active holds",
    className: "text-right",
    cell: (row) => <span className="figures text-psp-ink">{formatCount(row.activeHoldCount)}</span>,
  },
  {
    id: "heldAmount",
    header: "Held amount",
    className: "text-right",
    cell: (row) =>
      row.activeHoldCount ? (
        <Amount amount={row.activeHoldAmount} currency={row.currency} />
      ) : (
        <Plain value={null} />
      ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <Status looks={ACCOUNT_LOOKS} value={row.status} />,
  },
  {
    id: "updated",
    header: "Last updated",
    cell: (row) => <TimeCell value={row.updatedAt} />,
  },
];

/**
 * What the ledger holds for each merchant, per currency: available to pay out, reserved by
 * payouts in flight, and the two together. Live from the ledger and read-only.
 */
export function BalancesRegister({
  initial,
  initialError,
  initialQuery,
  canExport,
}: {
  initial: MerchantBalancesReport | null;
  initialError: ServiceError | null;
  initialQuery: BalancesQuery;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadMerchantBalancesAction);
  const { query, data } = list;
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const pageRows = data?.page.records ?? [];
  const rows = term
    ? pageRows.filter((row) => row.merchantName?.toLowerCase().includes(term))
    : pageRows;
  // Sorts only the rows on this page: the service always returns the largest available first.
  const sorted = useClientSort(rows, columns);
  const totals = data?.totalsByStatus ?? {};
  const filtered = Boolean(query.organisationId || query.currency || query.status);
  const available = amountsTile(data?.availableByCurrency, filtered);
  const reserved = amountsTile(data?.reservedByCurrency, filtered);
  const merchants = Object.values(totals).reduce((sum, count) => sum + count, 0);

  return (
    <FinanceList
      label="Merchant balances"
      busy={list.pending}
      figures={[
        {
          id: "balances",
          icon: Wallet,
          hue: "blue",
          label: "Merchant balances",
          value: data ? formatCount(merchants) : "—",
          note: "Per merchant and currency",
        },
        {
          id: "available",
          icon: CircleCheck,
          hue: "teal",
          label: "Available",
          value: available.value,
          note: available.note,
        },
        {
          id: "reserved",
          icon: Lock,
          hue: "amber",
          label: "Reserved by payouts",
          value: reserved.value,
          note: reserved.note,
        },
        {
          id: "frozen",
          icon: Snowflake,
          hue: totals.FROZEN ? "red" : "grey",
          label: "Frozen",
          value: data ? formatCount(totals.FROZEN ?? 0) : "—",
          warn: Boolean(totals.FROZEN),
          note: totals.FROZEN ? "Payouts stopped" : undefined,
        },
      ]}
      banner={
        <>
          {list.error && <ReportProblem error={list.error} onRetry={() => list.load(query)} />}
          {term && (
            <p role="status" className="text-note text-psp-muted">
              Showing {formatCount(rows.length)} of {formatCount(pageRows.length)} balances on this
              page matching the merchant name. Summary figures cover all results for the current
              filters.
            </p>
          )}
        </>
      }
      toolbar={{
        search: {
          value: search,
          onChange: setSearch,
          label: "Search merchant names on this page",
          placeholder: "Merchant name (this page)",
        },
        filters: (
          <>
            <FilterSelect
              label="Status"
              value={query.status}
              onChange={(value) => list.update({ status: value })}
            >
              <option value="">Any status</option>
              {Object.entries(ACCOUNT_LOOKS).map(([value, look]) => (
                <option key={value} value={value}>
                  {look.label}
                </option>
              ))}
            </FilterSelect>
          </>
        ),
        actions: (
          <>
            <RefreshAction onClick={() => list.load(query)} busy={list.pending} />
            <ExportButton
              exportAction={() => exportBalancesAction(query)}
              disabled={!canExport}
              iconOnly
            />
          </>
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Merchant balances"
          columns={columns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => `${row.organisationId}-${row.currency}`}
          loading={list.pending && !data}
          error={!data && list.error ? "Merchant balances could not be loaded." : undefined}
          filtered={filtered || Boolean(term)}
          onRetry={() => list.load(query)}
          empty={{
            title: "No merchant balances yet",
            body: "A balance appears once money is credited to a merchant.",
          }}
          onRowOpen={(row) =>
            row.availableAccountId !== null && router.push(statementHref(row.availableAccountId))
          }
          rowOpenLabel={(row) => `Open the statement for ${merchantOf(row)}`}
          rowActions={(row) => (
            <RowActions
              label={`${merchantOf(row)} ${row.currency}`}
              actions={balanceActions(row, router.push)}
            />
          )}
        />
      }
      pagination={
        data && (
          <Pagination
            page={query.page}
            pageSize={query.pageSize as PageSize}
            totalItems={data.page.totalRecords}
            onPageChange={list.toPage}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint={
              term ? "Pagination covers all results; name search applies to each page." : undefined
            }
          />
        )
      }
    />
  );
}

function balanceActions(row: MerchantBalanceRow, go: (href: string) => void): RowAction[] {
  const actions: RowAction[] = [];
  if (row.availableAccountId !== null)
    actions.push({
      label: "Available account statement",
      icon: BookOpen,
      onSelect: () => go(statementHref(row.availableAccountId!)),
    });
  if (row.reservedAccountId !== null)
    actions.push({
      label: "Reserved account statement",
      icon: BookOpen,
      onSelect: () => go(statementHref(row.reservedAccountId!)),
    });
  actions.push({
    label: "Its active holds",
    icon: Lock,
    onSelect: () =>
      go(holdsHref({ organisation: String(row.organisationId), currency: row.currency })),
  });
  return actions;
}

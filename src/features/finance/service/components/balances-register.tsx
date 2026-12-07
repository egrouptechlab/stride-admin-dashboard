"use client";
import { useRouter } from "next/navigation";
import { BookOpen, CircleCheck, Lock, Snowflake, Wallet } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { formatCount } from "@/features/collections/service/model";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { loadMerchantBalancesAction } from "../actions";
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
import { FinanceList, RefreshAction, useReportList, useTypedFilter } from "./parts";

/** One value to a cell: each amount in its own column. */
const columns: DataColumn<MerchantBalanceRow>[] = [
  {
    id: "organisation",
    header: "Organisation",
    pinned: true,
    cell: (row) => (
      <span className="font-mono font-semibold text-psp-ink">#{row.organisationId}</span>
    ),
  },
  {
    id: "currency",
    header: "Currency",
    cell: (row) => <Plain value={row.currency} mono />,
  },
  {
    id: "available",
    header: "Available",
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
    header: "Held by active holds",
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
}: {
  initial: MerchantBalancesReport | null;
  initialError: ServiceError | null;
  initialQuery: BalancesQuery;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadMerchantBalancesAction);
  const { query, data } = list;
  const [organisation, setOrganisation] = useTypedFilter(query.organisationId, (value) =>
    list.update({ organisationId: value })
  );
  const [currency, setCurrency] = useTypedFilter(query.currency, (value) =>
    list.update({ currency: value.toUpperCase() })
  );
  const choice = useColumnChoice("finance-balances", columns);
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
        list.error ? (
          <ReportProblem error={list.error} onRetry={() => list.load(query)} />
        ) : undefined
      }
      toolbar={{
        filters: (
          <>
            <ToolbarInput
              label="Organisation"
              value={organisation}
              onChange={(value) => setOrganisation(value.replace(/\D/g, ""))}
              placeholder="Organisation ID"
              inputMode="numeric"
              maxLength={18}
              mono
              className="w-44"
            />
            <ToolbarInput
              label="Currency"
              value={currency}
              onChange={(value) => setCurrency(value.replace(/[^a-z]/gi, "").toUpperCase())}
              placeholder="Currency"
              maxLength={3}
              mono
              className="w-32"
            />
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
            <FilterSelect
              label="Sort by"
              value={query.sort}
              onChange={(value) =>
                list.update({ sort: (value || "available") as BalancesQuery["sort"] })
              }
            >
              <option value="available">Largest available</option>
              <option value="total">Largest total</option>
            </FilterSelect>
          </>
        ),
        actions: (
          <>
            {choice.menu}
            <RefreshAction onClick={() => list.load(query)} busy={list.pending} />
          </>
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Merchant balances"
          columns={choice.visible}
          rows={data?.page.records ?? []}
          getRowId={(row) => `${row.organisationId}-${row.currency}`}
          loading={list.pending && !data}
          error={!data && list.error ? "Merchant balances could not be loaded." : undefined}
          filtered={filtered}
          onRetry={() => list.load(query)}
          empty={{
            title: "No merchant balances yet",
            body: "A balance appears once money is credited to a merchant.",
          }}
          onRowOpen={(row) =>
            row.availableAccountId !== null && router.push(statementHref(row.availableAccountId))
          }
          rowOpenLabel={(row) => `Open the statement for organisation ${row.organisationId}`}
          rowActions={(row) => (
            <RowActions
              label={`Organisation ${row.organisationId} ${row.currency}`}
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
            onPageChange={(page) => list.load({ ...query, page })}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint={query.sort === "total" ? "Largest total first" : "Largest available first"}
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

"use client";
import { useRouter } from "next/navigation";
import { BookOpen, CircleCheck, Coins, Landmark, Snowflake } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { formatCount } from "@/features/collections/service/model";
import { RowActions } from "@/components/data-table/row-actions";
import { loadAccountsAction } from "../actions";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  ACCOUNT_TYPE_PURPOSES,
  label,
  normalSideLabel,
  OWNER_TYPE_LABELS,
  statementHref,
  type AccountRow,
  type AccountsQuery,
  type ReportPage,
  type ServiceError,
} from "../model";
import { Amount, Plain, ReportProblem, Status, TimeCell } from "./cells";
import { FinanceList, RefreshAction, useReportList, useTypedFilter } from "./parts";

/** One value to a cell; the rarer columns wait in the Columns menu. */
const columns: DataColumn<AccountRow>[] = [
  {
    id: "account",
    header: "Account",
    pinned: true,
    cell: (row) => <span className="truncate font-semibold text-psp-ink">{row.accountName}</span>,
  },
  {
    id: "accountId",
    header: "Account ID",
    cell: (row) => <Plain value={`#${row.accountId}`} mono />,
  },
  {
    id: "type",
    header: "Type",
    cell: (row) => <Plain value={label(ACCOUNT_TYPE_LABELS, row.accountType)} />,
  },
  {
    id: "purpose",
    header: "Purpose",
    cell: (row) => <Plain value={ACCOUNT_TYPE_PURPOSES[row.accountType]} />,
  },
  {
    id: "owner",
    header: "Owner",
    cell: (row) => <Plain value={label(OWNER_TYPE_LABELS, row.ownerType)} />,
  },
  {
    id: "ownerRef",
    header: "Owner reference",
    cell: (row) =>
      row.ownerName ? (
        <span className="flex min-w-0 flex-col">
          <span className="truncate text-psp-ink">{row.ownerName}</span>
          <span className="font-mono text-note text-psp-muted">#{row.ownerRef}</span>
        </span>
      ) : (
        <Plain value={row.ownerRef} mono />
      ),
  },
  {
    id: "currency",
    header: "Currency",
    cell: (row) => <Plain value={row.currency} mono />,
  },
  {
    id: "side",
    header: "Normal side",
    cell: (row) => <Plain value={normalSideLabel(row.balanceIncreasesOn)} />,
  },
  {
    id: "balance",
    header: "Balance",
    className: "text-right",
    // Below zero is a problem only where the account may not go there.
    cell: (row) => (
      <Amount amount={row.balance} currency={row.currency} strong problem={!row.allowNegative} />
    ),
  },
  {
    id: "entries",
    header: "Entries",
    className: "text-right",
    cell: (row) => (
      <Plain value={row.entryCount == null ? null : formatCount(row.entryCount)} mono />
    ),
  },
  {
    id: "lastEntry",
    header: "Last entry",
    cell: (row) => <TimeCell value={row.lastEntryAt} />,
  },
  {
    id: "negative",
    header: "May go negative",
    optional: true,
    cell: (row) => <Plain value={row.allowNegative ? "Yes" : "No"} />,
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

/** Every ledger account with its live balance. A row opens the account's statement. */
export function AccountsRegister({
  initial,
  initialError,
  initialQuery,
}: {
  initial: ReportPage<AccountRow> | null;
  initialError: ServiceError | null;
  initialQuery: AccountsQuery;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadAccountsAction);
  const { query, data } = list;
  const [ownerRef, setOwnerRef] = useTypedFilter(query.ownerRef, (value) =>
    list.update({ ownerRef: value })
  );
  const [currency, setCurrency] = useTypedFilter(query.currency, (value) =>
    list.update({ currency: value.toUpperCase() })
  );
  const choice = useColumnChoice("finance-accounts", columns);
  const filtered = Boolean(
    query.accountType || query.ownerType || query.ownerRef || query.currency || query.status
  );
  const rows = data?.records;
  const active = rows?.filter((row) => row.status === "ACTIVE").length;
  const frozen = rows?.filter((row) => row.status === "FROZEN").length;
  const currencies = rows ? new Set(rows.map((row) => row.currency)).size : undefined;

  return (
    <FinanceList
      label="Ledger accounts"
      busy={list.pending}
      figures={[
        {
          id: "accounts",
          icon: Landmark,
          hue: "blue",
          label: filtered ? "Matching accounts" : "Ledger accounts",
          value: data ? formatCount(data.totalRecords) : "—",
          note: "All matching pages",
        },
        {
          id: "active",
          icon: CircleCheck,
          hue: "teal",
          label: "Active",
          value: active === undefined ? "—" : formatCount(active),
          note: "This page",
        },
        {
          id: "frozen",
          icon: Snowflake,
          hue: frozen ? "amber" : "grey",
          label: "Frozen",
          value: frozen === undefined ? "—" : formatCount(frozen),
          note: "This page",
        },
        {
          id: "currencies",
          icon: Coins,
          hue: "violet",
          label: "Currencies",
          value: currencies === undefined ? "—" : formatCount(currencies),
          note: "This page",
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
            <FilterSelect
              label="Account type"
              value={query.accountType}
              onChange={(value) => list.update({ accountType: value })}
            >
              <option value="">Any type</option>
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </FilterSelect>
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
        advancedFilters: {
          active: [
            ...(query.ownerType ? ["Owner"] : []),
            ...(ownerRef || query.ownerRef ? ["Owner reference"] : []),
            ...(currency || query.currency ? ["Currency"] : []),
            ...(query.sort !== "accountName" ? ["Sort"] : []),
          ],
          content: (
            <>
              <FilterSelect
                label="Owner"
                value={query.ownerType}
                onChange={(value) => list.update({ ownerType: value })}
              >
                <option value="">Any owner</option>
                {Object.entries(OWNER_TYPE_LABELS).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </FilterSelect>
              <ToolbarInput
                label="Owner ref"
                value={ownerRef}
                onChange={setOwnerRef}
                placeholder="Owner reference"
                maxLength={40}
                mono
                className="w-48"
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
                label="Sort by"
                value={query.sort}
                onChange={(value) =>
                  list.update({ sort: (value || "accountName") as AccountsQuery["sort"] })
                }
              >
                <option value="accountName">Name</option>
                <option value="balance">Largest balance</option>
              </FilterSelect>
            </>
          ),
        },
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
          label="Ledger accounts"
          columns={choice.visible}
          rows={data?.records ?? []}
          getRowId={(row) => row.accountId}
          loading={list.pending && !data}
          error={!data && list.error ? "Ledger accounts could not be loaded." : undefined}
          filtered={filtered}
          onRetry={() => list.load(query)}
          empty={{ title: "No ledger accounts", body: "Accounts are opened by the ledger itself." }}
          onRowOpen={(row) => router.push(statementHref(row.accountId))}
          rowOpenLabel={(row) => `Open the statement for ${row.accountName}`}
          rowActions={(row) => (
            <RowActions
              label={row.accountName}
              actions={[
                {
                  label: "Open statement",
                  icon: BookOpen,
                  onSelect: () => router.push(statementHref(row.accountId)),
                },
              ]}
            />
          )}
        />
      }
      pagination={
        data && (
          <Pagination
            page={query.page}
            pageSize={query.pageSize as PageSize}
            totalItems={data.totalRecords}
            onPageChange={(page) => list.load({ ...query, page })}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint={query.sort === "balance" ? "Largest balance first" : "By name"}
          />
        )
      }
    />
  );
}

"use client";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { loadAccountsAction } from "../actions";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_TYPE_LABELS,
  label,
  OWNER_TYPE_LABELS,
  statementHref,
  type AccountRow,
  type AccountsQuery,
  type ReportPage,
  type ServiceError,
} from "../model";
import { Amount, OwnerCell, ReportProblem, showTime, Status } from "./cells";
import { RefreshAction, useReportList, useTypedFilter } from "./parts";

const columns: DataColumn<AccountRow>[] = [
  {
    id: "account",
    header: "Account",
    pinned: true,
    cell: (row) => (
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-semibold text-psp-ink">{row.accountName}</span>
        <span className="text-note text-psp-muted">
          {label(ACCOUNT_TYPE_LABELS, row.accountType)} · #{row.accountId}
        </span>
      </span>
    ),
  },
  {
    id: "owner",
    header: "Owner",
    cell: (row) => <OwnerCell ownerType={row.ownerType} ownerRef={row.ownerRef} />,
  },
  {
    id: "side",
    header: "Grows by",
    cell: (row) => (
      <span className="text-psp-body">
        {row.balanceIncreasesOn === "DEBIT" ? "Debit" : "Credit"}
      </span>
    ),
  },
  {
    id: "balance",
    header: "Balance",
    className: "text-right",
    cell: (row) => (
      <span className="flex flex-col items-end">
        {/* Below zero is a problem only where the account may not go there. */}
        <Amount amount={row.balance} currency={row.currency} strong problem={!row.allowNegative} />
        {row.allowNegative && <span className="text-note text-psp-muted">May go negative</span>}
      </span>
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <Status looks={ACCOUNT_LOOKS} value={row.status} />,
  },
  {
    id: "updated",
    header: "Updated",
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.updatedAt)}</span>,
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
  const filtered = Boolean(
    query.accountType || query.ownerType || query.ownerRef || query.currency || query.status
  );

  return (
    <RegisterLayout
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
                list.update({ sort: (value || "accountName") as AccountsQuery["sort"] })
              }
            >
              <option value="accountName">Name</option>
              <option value="balance">Largest balance</option>
            </FilterSelect>
          </>
        ),
        actions: <RefreshAction onClick={() => list.load(query)} busy={list.pending} />,
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Ledger accounts"
          columns={columns}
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
            layout="centered"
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

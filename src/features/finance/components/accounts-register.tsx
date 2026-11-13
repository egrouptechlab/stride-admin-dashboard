"use client";
import { useRouter } from "next/navigation";
import { ExternalLink } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { Money } from "@/components/ui/money";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { loadAccountsPageAction } from "../actions";
import {
  ACCOUNT_LOOKS,
  ACCOUNT_SORT_FIELDS,
  ACCOUNT_TYPE_LABELS,
  OWNER_TYPE_LABELS,
  statementHref,
  type AccountQuery,
  type LedgerAccount,
  type Page,
} from "../model";

const columns: DataColumn<LedgerAccount>[] = [
  {
    id: "name",
    header: "Account",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-semibold">{row.name}</span>
        <span className="text-[12.5px] text-psp-body">
          {ACCOUNT_TYPE_LABELS[row.accountType] ?? row.accountType}
        </span>
      </span>
    ),
  },
  {
    id: "owner",
    header: "Owner",
    cell: (row) => (
      <span className="flex flex-col">
        <span>{row.owner?.name ?? "Platform"}</span>
        <span className="text-[12.5px] text-psp-body">
          {OWNER_TYPE_LABELS[row.ownerType] ?? row.ownerType}
        </span>
      </span>
    ),
  },
  {
    id: "side",
    header: "Normal side",
    cell: (row) => (row.normalSide === "DEBIT" ? "Debit" : "Credit"),
  },
  {
    id: "balance",
    header: "Balance",
    className: "text-right",
    cell: (row) => (
      <Money amount={row.balance} currency={row.currency} problem className="font-semibold" />
    ),
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => {
      const look = statusLook(ACCOUNT_LOOKS, row.status);
      return (
        <StatusBadge tone={look.tone} dot>
          {look.label}
        </StatusBadge>
      );
    },
  },
];

/** FIN-02: every ledger account; a row opens its statement. Read-only. */
export function AccountsRegister({
  initial,
  initialQuery,
}: {
  initial: Page<LedgerAccount>;
  initialQuery: AccountQuery;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadAccountsPageAction);
  const { query } = list;
  const page = list.data as Page<LedgerAccount>;
  return (
    <RegisterLayout
      toolbar={{
        search: {
          value: query.search ?? "",
          onChange: (search) => list.filter({ search }),
          label: "Search ledger accounts",
          placeholder: "Account or owner name",
        },
        filters: (
          <>
            <FilterSelect
              label="Account type"
              value={query.accountType ?? ""}
              onChange={(accountType) => list.filter({ accountType: accountType || undefined })}
            >
              <option value="">Every account type</option>
              {Object.entries(ACCOUNT_TYPE_LABELS).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Owner"
              value={query.ownerType ?? ""}
              onChange={(ownerType) => list.filter({ ownerType: ownerType || undefined })}
            >
              <option value="">Every owner</option>
              {Object.entries(OWNER_TYPE_LABELS).map(([code, name]) => (
                <option key={code} value={code}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Status"
              value={query.status ?? ""}
              onChange={(status) => list.filter({ status: status || undefined })}
            >
              <option value="">Any status</option>
              {Object.entries(ACCOUNT_LOOKS).map(([code, look]) => (
                <option key={code} value={code}>
                  {look.label}
                </option>
              ))}
            </FilterSelect>
          </>
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Ledger accounts"
          columns={serverSortable(columns, Object.keys(ACCOUNT_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => String(row.id)}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(query.search || query.accountType || query.ownerType || query.status)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(statementHref(row.id))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={row.name}
              actions={[
                {
                  label: "Open statement",
                  icon: ExternalLink,
                  onSelect: () => router.push(statementHref(row.id)),
                },
              ]}
            />
          )}
        />
      }
      pagination={
        <Pagination
          layout="centered"
          page={page.page}
          pageSize={page.pageSize as PageSize}
          totalItems={page.totalItems}
          onPageChange={(next) => list.filter({ page: next }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Open an account for its statement"
        />
      }
    />
  );
}

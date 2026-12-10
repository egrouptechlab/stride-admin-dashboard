"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { BookOpen, CircleCheck, Landmark, TriangleAlert } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { formatCount } from "@/features/collections/service/model";
import { RowActions } from "@/components/data-table/row-actions";
import { ExportButton } from "@/components/ui/export-button";
import { InfoNote } from "@/components/ui/info-note";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { cn } from "@/lib/utils";
import { loadFindingsAction } from "../actions";
import { exportFindingsAction } from "../export-actions";
import {
  ACCOUNT_TYPE_LABELS,
  isZeroAmount,
  label,
  RULE_LABELS,
  statementHref,
  type FindingRow,
  type FindingsQuery,
  type ReportPage,
  type ServiceError,
} from "../model";
import { Amount, Plain, ReportProblem, TimeCell } from "./cells";
import { FinanceList, RefreshAction, useReportList } from "./parts";

/** A provider-held account, as the float position names it; findings carry only its id. */
export interface HeldAccount {
  accountId: number;
  accountName: string;
  accountType: string;
  currency: string;
}

function columnsFor(accounts: ReadonlyMap<number, HeldAccount>): DataColumn<FindingRow>[] {
  const currencyOf = (row: FindingRow) => accounts.get(row.accountId)?.currency ?? "";
  return [
    {
      id: "finding",
      header: "Finding",
      pinned: true,
      cell: (row) => (
        <span className="font-mono font-semibold text-psp-ink">F-{row.findingId}</span>
      ),
    },
    {
      id: "rule",
      header: "Rule",
      cell: (row) => <Plain value={RULE_LABELS[row.rule]?.label ?? row.rule} />,
    },
    {
      id: "account",
      header: "Account",
      cell: (row) => (
        <span className="truncate font-semibold text-psp-ink">
          {accounts.get(row.accountId)?.accountName ?? `Account #${row.accountId}`}
        </span>
      ),
    },
    {
      id: "accountType",
      header: "Account type",
      cell: (row) => {
        const account = accounts.get(row.accountId);
        return <Plain value={account ? label(ACCOUNT_TYPE_LABELS, account.accountType) : null} />;
      },
    },
    {
      id: "provider",
      header: "Provider says",
      className: "text-right",
      cell: (row) =>
        row.providerBalance === null ? (
          <span className="text-psp-muted">Not reported</span>
        ) : (
          <Amount amount={row.providerBalance} currency={currencyOf(row)} />
        ),
    },
    {
      id: "ledger",
      header: "Ledger says",
      className: "text-right",
      cell: (row) =>
        row.ledgerBalance === null ? (
          <Plain value={null} />
        ) : (
          <Amount amount={row.ledgerBalance} currency={currencyOf(row)} />
        ),
    },
    {
      id: "difference",
      header: "Difference",
      className: "text-right",
      cell: (row) =>
        row.difference === null ? (
          <Plain value={null} />
        ) : (
          <span
            className={cn(
              "font-semibold",
              isZeroAmount(row.difference) ? "text-psp-ink" : "text-psp-danger"
            )}
          >
            <Amount amount={row.difference} currency={currencyOf(row)} />
          </span>
        ),
    },
    {
      id: "providerAt",
      header: "Provider balance at",
      cell: (row) => <TimeCell value={row.providerBalanceAt} />,
    },
    { id: "first", header: "First seen", cell: (row) => <TimeCell value={row.firstSeenAt} /> },
    { id: "last", header: "Last seen", cell: (row) => <TimeCell value={row.lastSeenAt} /> },
    { id: "resolved", header: "Resolved", cell: (row) => <TimeCell value={row.resolvedAt} /> },
  ];
}

/**
 * Where a provider's balance and the ledger disagree, from finance-service's reconciliation.
 * Open findings show oldest first; a finding resolves itself once the two agree again.
 */
export function FindingsRegister({
  initial,
  initialError,
  initialQuery,
  accounts,
  canExport,
}: {
  initial: ReportPage<FindingRow> | null;
  initialError: ServiceError | null;
  initialQuery: FindingsQuery;
  /** Every provider-held account; null when the float position couldn't be read. */
  accounts: HeldAccount[] | null;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadFindingsAction);
  const { query, data } = list;
  const byId = useMemo(
    () => new Map((accounts ?? []).map((account) => [account.accountId, account])),
    [accounts]
  );
  const columns = useMemo(() => columnsFor(byId), [byId]);
  const filtered = Boolean(query.rule || query.accountId);

  return (
    <FinanceList
      label="Reconcile findings"
      busy={list.pending}
      figures={[
        {
          id: "findings",
          icon: query.status === "OPEN" ? TriangleAlert : CircleCheck,
          hue: query.status === "OPEN" ? (data?.totalRecords ? "red" : "teal") : "grey",
          label: query.status === "OPEN" ? "Open findings" : "Resolved findings",
          value: data ? formatCount(data.totalRecords) : "—",
          warn: query.status === "OPEN" && Boolean(data?.totalRecords),
        },
        {
          id: "accounts",
          icon: Landmark,
          hue: "blue",
          label: "Provider-held accounts",
          value: accounts ? formatCount(accounts.length) : "—",
        },
      ]}
      tabs={
        <SegmentedFilter
          label="Finding status"
          value={query.status}
          onChange={(value) => list.update({ status: value as FindingsQuery["status"] })}
          options={[
            { value: "OPEN", label: "Open" },
            { value: "RESOLVED", label: "Resolved" },
          ]}
        />
      }
      banner={
        <>
          {list.error && <ReportProblem error={list.error} onRetry={() => list.load(query)} />}
          {accounts === null && (
            <InfoNote label="Account names unavailable">
              The float position couldn&apos;t be read, so accounts show by number and amounts
              without their currency.
            </InfoNote>
          )}
        </>
      }
      toolbar={{
        filters: (
          <>
            <FilterSelect
              label="Rule"
              value={query.rule}
              onChange={(value) => list.update({ rule: value })}
            >
              <option value="">Any rule</option>
              {Object.entries(RULE_LABELS).map(([value, rule]) => (
                <option key={value} value={value}>
                  {rule.label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Account"
              value={query.accountId}
              onChange={(value) => list.update({ accountId: value })}
            >
              <option value="">Any account</option>
              {(accounts ?? []).map((account) => (
                <option key={account.accountId} value={String(account.accountId)}>
                  {account.accountName} · {account.currency}
                </option>
              ))}
            </FilterSelect>
          </>
        ),
        actions: (
          <>
            <RefreshAction onClick={() => list.load(query)} busy={list.pending} />
            <ExportButton
              exportAction={() => exportFindingsAction(query)}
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
          label="Reconcile findings"
          columns={columns}
          rows={data?.records ?? []}
          getRowId={(row) => row.findingId}
          loading={list.pending && !data}
          error={!data && list.error ? "Findings could not be loaded." : undefined}
          filtered={filtered}
          onRetry={() => list.load(query)}
          empty={
            query.status === "OPEN"
              ? {
                  title: "Nothing to reconcile",
                  body: "Every provider balance agrees with the ledger.",
                }
              : { title: "No resolved findings yet" }
          }
          onRowOpen={(row) => router.push(statementHref(row.accountId))}
          rowOpenLabel={(row) => `Open the statement for account ${row.accountId}`}
          rowActions={(row) => (
            <RowActions
              label={`Finding F-${row.findingId}`}
              actions={[
                {
                  label: "Open the account's statement",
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
            hint={query.status === "OPEN" ? "Oldest first" : "Newest first"}
          />
        )
      }
    />
  );
}

"use client";
import { useMemo } from "react";
import { useRouter } from "next/navigation";
import { BookOpen } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { InfoNote } from "@/components/ui/info-note";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { cn } from "@/lib/utils";
import { loadFindingsAction } from "../actions";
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
import { Amount, ReportProblem, showTime } from "./cells";
import { RefreshAction, useReportList } from "./parts";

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
        <span className="flex flex-col">
          <span className="font-semibold text-psp-ink">
            {RULE_LABELS[row.rule]?.label ?? row.rule}
          </span>
          <span className="font-mono text-note text-psp-muted">F-{row.findingId}</span>
        </span>
      ),
    },
    {
      id: "account",
      header: "Account",
      cell: (row) => {
        const account = accounts.get(row.accountId);
        return (
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-semibold text-psp-ink">
              {account?.accountName ?? `Account #${row.accountId}`}
            </span>
            <span className="text-note text-psp-muted">
              {account ? `${label(ACCOUNT_TYPE_LABELS, account.accountType)} · ` : ""}#
              {row.accountId}
            </span>
          </span>
        );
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
          <span className="text-psp-muted">—</span>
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
          <span className="text-psp-muted">—</span>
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
      id: "seen",
      header: "Seen",
      cell: (row) => (
        <span className="flex flex-col whitespace-nowrap">
          <span>First {showTime(row.firstSeenAt)}</span>
          <span className="text-note text-psp-muted">
            {row.resolvedAt
              ? `Resolved ${showTime(row.resolvedAt)}`
              : row.lastSeenAt
                ? `Last seen ${showTime(row.lastSeenAt)}`
                : ""}
          </span>
        </span>
      ),
    },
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
}: {
  initial: ReportPage<FindingRow> | null;
  initialError: ServiceError | null;
  initialQuery: FindingsQuery;
  /** Every provider-held account; null when the float position couldn't be read. */
  accounts: HeldAccount[] | null;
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
    <RegisterLayout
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
        actions: <RefreshAction onClick={() => list.load(query)} busy={list.pending} />,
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
            layout="centered"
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

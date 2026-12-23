"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  ArrowRight,
  BookText,
  Layers3,
  LockKeyhole,
  RefreshCw,
  Scale,
  ShieldCheck,
  TriangleAlert,
  type LucideIcon,
} from "lucide-react";
import {
  DataTable,
  type DataColumn,
  type DataTableProps,
} from "@/components/data-table/data-table";
import { ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { formatCount } from "@/features/collections/service/model";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/ui/panel";
import { StatusBadge } from "@/components/ui/status-badge";
import { cn } from "@/lib/utils";
import {
  ACCOUNT_TYPE_LABELS,
  ENTRY_TYPE_LABELS,
  findingsHref,
  isZeroAmount,
  label,
  type LedgerControls,
  type ServiceError,
} from "../model";
import { AccountLink, Plain, Amount, EntryLink, ReportProblem, showTime, TimeCell } from "./cells";

const trialBalanceColumns = (
  checkedAt: string
): DataColumn<LedgerControls["trialBalance"][number]>[] => [
  {
    id: "currency",
    header: "Currency",
    pinned: true,
    sortValue: (row) => row.currency,
    cell: (row) => <span className="font-mono font-semibold">{row.currency}</span>,
  },
  {
    id: "debitSide",
    header: "Debit balance",
    className: "text-right",
    cell: (row) => <Amount amount={row.debitSide} currency={row.currency} />,
  },
  {
    id: "creditSide",
    header: "Credit balance",
    className: "text-right",
    cell: (row) => <Amount amount={row.creditSide} currency={row.currency} />,
  },
  {
    id: "difference",
    header: "Difference",
    className: "text-right",
    cell: (row) => (
      <span
        className={cn(
          "font-semibold",
          isZeroAmount(row.difference) ? "text-psp-success" : "text-psp-danger"
        )}
      >
        <Amount amount={row.difference} currency={row.currency} />
      </span>
    ),
  },
  {
    id: "check",
    header: "Status",
    sortValue: (row) => !isZeroAmount(row.difference),
    cell: (row) => (
      <StatusBadge tone={isZeroAmount(row.difference) ? "success" : "danger"} dot>
        {isZeroAmount(row.difference) ? "Balanced" : "Out of balance"}
      </StatusBadge>
    ),
  },
  {
    id: "checkedAt",
    header: "Last checked",
    cell: () => <TimeCell value={checkedAt} />,
  },
];

const unbalancedEntryColumns: DataColumn<LedgerControls["unbalancedEntries"][number]>[] = [
  {
    id: "entry",
    header: "Entry",
    pinned: true,
    sortValue: (row) => row.journalEntryId,
    cell: (row) => <EntryLink id={row.journalEntryId} />,
  },
  {
    id: "type",
    header: "Type",
    sortValue: (row) => label(ENTRY_TYPE_LABELS, row.entryType),
    cell: (row) => <StatusBadge>{label(ENTRY_TYPE_LABELS, row.entryType)}</StatusBadge>,
  },
  {
    id: "debits",
    header: "Debits",
    className: "text-right",
    cell: (row) => <Amount amount={row.totalDebit} currency={row.currency} />,
  },
  {
    id: "credits",
    header: "Credits",
    className: "text-right",
    cell: (row) => <Amount amount={row.totalCredit} currency={row.currency} />,
  },
  {
    id: "posted",
    header: "Posted",
    sortValue: (row) => dateSortValue(row.createdAt),
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.createdAt)}</span>,
  },
];

const balanceMismatchColumns: DataColumn<LedgerControls["balanceMismatches"][number]>[] = [
  {
    id: "account",
    header: "Account",
    pinned: true,
    sortValue: (row) => row.accountName,
    cell: (row) => <AccountLink accountId={row.accountId} accountName={row.accountName} />,
  },
  {
    id: "accountType",
    header: "Account type",
    sortValue: (row) => label(ACCOUNT_TYPE_LABELS, row.accountType),
    cell: (row) => <Plain value={label(ACCOUNT_TYPE_LABELS, row.accountType)} />,
  },
  {
    id: "stored",
    header: "Stored",
    className: "text-right",
    cell: (row) => <Amount amount={row.storedBalance} currency={row.currency} />,
  },
  {
    id: "newestLine",
    header: "Newest line",
    className: "text-right",
    cell: (row) => <Amount amount={row.newestLineBalance} currency={row.currency} />,
  },
  {
    id: "difference",
    header: "Difference",
    className: "text-right font-semibold text-psp-danger",
    cell: (row) => <Amount amount={row.difference} currency={row.currency} />,
  },
];

const reservedMismatchColumns: DataColumn<LedgerControls["reservedMismatches"][number]>[] = [
  {
    id: "account",
    header: "Account",
    pinned: true,
    sortValue: (row) => row.accountName,
    cell: (row) => <AccountLink accountId={row.accountId} accountName={row.accountName} />,
  },
  {
    id: "accountType",
    header: "Account type",
    sortValue: (row) => label(ACCOUNT_TYPE_LABELS, row.accountType),
    cell: (row) => <Plain value={label(ACCOUNT_TYPE_LABELS, row.accountType)} />,
  },
  {
    id: "stored",
    header: "Stored",
    className: "text-right",
    cell: (row) => <Amount amount={row.storedBalance} currency={row.currency} />,
  },
  {
    id: "activeHolds",
    header: "Active holds",
    className: "text-right",
    cell: (row) => <Amount amount={row.activeHolds} currency={row.currency} />,
  },
  {
    id: "difference",
    header: "Difference",
    className: "text-right font-semibold text-psp-danger",
    cell: (row) => <Amount amount={row.difference} currency={row.currency} />,
  },
];

/** How many checks fail: each unbalanced currency and entry, and each mismatched account. */
export function controlBreaks(data: LedgerControls): number {
  return (
    data.trialBalance.filter((row) => !isZeroAmount(row.difference)).length +
    data.unbalancedEntries.length +
    data.balanceMismatches.length +
    data.reservedMismatches.length
  );
}

/**
 * The ledger's own checks, always fresh: per currency the debit-side accounts equal the
 * credit-side ones, every entry's lines balance, every stored balance equals its newest line's
 * running balance, and every reserved account holds exactly its active holds. Read-only: a break
 * is fixed at its source.
 */
export function ControlsView({ data }: { data: LedgerControls }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const breaks = controlBreaks(data);
  const unbalancedCurrencies = data.trialBalance.filter(
    (row) => !isZeroAmount(row.difference)
  ).length;
  const checks = [
    {
      id: "trial-balance",
      name: "Trial balance",
      icon: Scale,
      count: unbalancedCurrencies,
      detail: `${formatCount(data.trialBalance.length)} ${
        data.trialBalance.length === 1 ? "currency" : "currencies"
      } checked`,
      empty: data.trialBalance.length === 0,
    },
    {
      id: "entry-checks",
      name: "Journal entries",
      icon: BookText,
      count: data.unbalancedEntries.length,
      detail: "Debits against credits",
    },
    {
      id: "account-checks",
      name: "Account balances",
      icon: Layers3,
      count: data.balanceMismatches.length,
      detail: "Stored balances against lines",
    },
    {
      id: "reserved-checks",
      name: "Reserved money",
      icon: LockKeyhole,
      count: data.reservedMismatches.length,
      detail: "Reserved balances against active holds",
    },
  ];
  const sections = [
    {
      id: "trial-balance",
      problem: unbalancedCurrencies > 0,
      content: (
        <ControlTable
          title="Trial balance"
          note="Debit and credit balances by currency"
          columns={trialBalanceColumns(data.checkedAt)}
          rows={data.trialBalance}
          getRowId={(row) => row.currency}
          rowActions={(row) => (
            <RowActions
              label={`${row.currency} trial balance`}
              actions={[
                {
                  label: "View ledger accounts",
                  icon: Layers3,
                  onSelect: () => router.push("/finance/accounts"),
                },
              ]}
            />
          )}
          emptyTitle="No ledger accounts to check yet."
        />
      ),
    },
    {
      id: "entry-checks",
      problem: data.unbalancedEntries.length > 0,
      content: (
        <ControlTable
          title="Entries that don't balance"
          note="Debits and credits differ"
          columns={unbalancedEntryColumns}
          rows={data.unbalancedEntries}
          getRowId={(row) => row.journalEntryId}
          searchText={(row) =>
            `JE-${row.journalEntryId} ${row.journalEntryId} ${label(ENTRY_TYPE_LABELS, row.entryType)} ${row.entryType} ${row.currency}`
          }
          searchPlaceholder="Search entries"
          emptyTitle="No unbalanced entries"
          emptyBody="Every entry balances."
        />
      ),
    },
    {
      id: "account-checks",
      problem: data.balanceMismatches.length > 0,
      content: (
        <ControlTable
          title="Accounts that don't match their lines"
          note="Stored balance against the newest line's running balance"
          columns={balanceMismatchColumns}
          rows={data.balanceMismatches}
          getRowId={(row) => row.accountId}
          searchText={(row) =>
            `${row.accountId} ${row.accountName} ${label(ACCOUNT_TYPE_LABELS, row.accountType)} ${row.accountType} ${row.currency}`
          }
          searchPlaceholder="Search accounts"
          emptyTitle="No account balance mismatches"
          emptyBody="Every account matches its lines."
        />
      ),
    },
    {
      id: "reserved-checks",
      problem: data.reservedMismatches.length > 0,
      content: (
        <ControlTable
          title="Reserved money that doesn't match its holds"
          note="Reserved balance against the sum of its active holds"
          columns={reservedMismatchColumns}
          rows={data.reservedMismatches}
          getRowId={(row) => row.accountId}
          searchText={(row) =>
            `${row.accountId} ${row.accountName} ${label(ACCOUNT_TYPE_LABELS, row.accountType)} ${row.accountType} ${row.currency}`
          }
          searchPlaceholder="Search accounts"
          emptyTitle="No reserved mismatches"
          emptyBody="Every reserved balance matches its active holds."
        />
      ),
    },
  ].sort((a, b) => Number(b.problem) - Number(a.problem));

  return (
    <div className="flex flex-col gap-6" aria-busy={pending}>
      <div
        className={cn(
          "overflow-hidden rounded-xl border surface-paper",
          !data.healthy && "border-psp-danger-line"
        )}
      >
        <div className="flex flex-wrap items-start justify-between gap-5 p-5 sm:p-6">
          <div className="flex min-w-0 items-start gap-4">
            <span
              aria-hidden="true"
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-xl",
                data.healthy
                  ? "bg-psp-success-soft text-psp-success"
                  : "bg-psp-danger-soft text-psp-danger"
              )}
            >
              {data.healthy ? <ShieldCheck size={24} /> : <TriangleAlert size={24} />}
            </span>
            <div className="flex min-w-0 flex-col gap-1">
              <span className="text-caption font-semibold uppercase tracking-wide text-psp-muted">
                Ledger integrity
              </span>
              <div
                role="status"
                aria-atomic="true"
                className="font-heading text-heading font-bold text-psp-ink"
              >
                {data.healthy
                  ? data.trialBalance.length
                    ? "Books balanced"
                    : "No ledger accounts"
                  : `Action required: ${formatCount(breaks)} ${breaks === 1 ? "break" : "breaks"}`}
              </div>
              <p className="max-w-2xl text-body text-psp-body">
                {data.healthy
                  ? data.trialBalance.length
                    ? "The ledger's three integrity checks are clear."
                    : "No ledger accounts to check yet."
                  : "Review the affected checks below. Corrections are made at their source."}
              </p>
            </div>
          </div>
          <Button
            variant="outline"
            disabled={pending}
            onClick={() => startTransition(() => router.refresh())}
          >
            <RefreshCw aria-hidden="true" className={cn(pending && "motion-safe:animate-spin")} />
            {pending ? "Refreshing…" : "Refresh checks"}
          </Button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-psp-divider bg-psp-surface px-5 py-3 text-note text-psp-muted sm:px-6">
          <span>Last checked {showTime(data.checkedAt)}</span>
          <span>
            Provider balances:{" "}
            <Link href={findingsHref()} className="font-semibold text-primary hover:underline">
              Open reconciliation
            </Link>
          </span>
        </div>
      </div>

      <section aria-labelledby="control-checks-heading" className="flex flex-col gap-3">
        <div>
          <h2
            id="control-checks-heading"
            className="font-heading text-title font-bold text-psp-ink"
          >
            Control checks
          </h2>
          <p className="text-note text-psp-muted">Select a check to see its details.</p>
        </div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {checks.map((check) => (
            <ControlCard key={check.id} {...check} />
          ))}
        </div>
      </section>

      <div className="flex flex-col gap-5">
        {sections.map((section) => (
          <div key={section.id} id={section.id} tabIndex={-1} className="scroll-mt-24">
            {section.content}
          </div>
        ))}
      </div>
    </div>
  );
}

function ControlTable<T>({
  title,
  note,
  columns,
  rows,
  getRowId,
  rowActions,
  searchText,
  searchPlaceholder,
  emptyTitle,
  emptyBody,
}: {
  title: string;
  note: string;
  columns: readonly DataColumn<T>[];
  rows: readonly T[];
  getRowId: (row: T) => string | number;
  rowActions?: DataTableProps<T>["rowActions"];
  searchText?: (row: T) => string;
  searchPlaceholder?: string;
  emptyTitle: string;
  emptyBody?: string;
}) {
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<PageSize>(10);
  const term = search.trim().toLowerCase();
  const matching =
    term && searchText ? rows.filter((row) => searchText(row).toLowerCase().includes(term)) : rows;
  const sorted = useClientSort(matching, columns);
  const currentPage = Math.min(page, Math.max(1, Math.ceil(sorted.rows.length / pageSize)));
  const pageRows = sorted.rows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <Panel level={2} flush title={title} note={note}>
      {searchText && (
        <div className="px-5 pt-4">
          <ListToolbar
            search={{
              value: search,
              onChange: (value) => {
                setSearch(value);
                setPage(1);
              },
              label: `Search ${title.toLowerCase()}`,
              placeholder: searchPlaceholder,
            }}
          />
        </div>
      )}
      <DataTable
        framed={false}
        look="modern"
        label={title}
        columns={columns}
        rows={pageRows}
        {...sorted.sorting}
        getRowId={getRowId}
        rowActions={rowActions}
        filtered={Boolean(term)}
        empty={{ title: emptyTitle, body: emptyBody }}
      />
      <div className="border-t border-psp-divider px-5">
        <Pagination
          page={currentPage}
          pageSize={pageSize}
          totalItems={sorted.rows.length}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
        />
      </div>
    </Panel>
  );
}

function ControlCard({
  id,
  name,
  icon: Icon,
  count,
  detail,
  empty = false,
}: {
  id: string;
  name: string;
  icon: LucideIcon;
  count: number;
  detail: string;
  empty?: boolean;
}) {
  return (
    <a
      href={`#${id}`}
      className={cn(
        "group flex min-w-0 flex-col gap-5 rounded-xl border surface-paper p-5 transition-shadow hover:shadow-md focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary",
        count > 0 && "border-psp-danger-line"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <span
          aria-hidden="true"
          className="flex size-10 items-center justify-center rounded-lg bg-psp-brand-soft text-primary"
        >
          <Icon size={19} />
        </span>
        <StatusBadge tone={count ? "danger" : empty ? "neutral" : "success"} dot>
          {count ? "Needs attention" : empty ? "No data" : "Clear"}
        </StatusBadge>
      </div>
      <div className="flex min-w-0 flex-col gap-1">
        <h3 className="font-heading text-title font-bold text-psp-ink">{name}</h3>
        <p className="text-note text-psp-muted">{detail}</p>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-psp-divider pt-3">
        <span
          className={cn("text-body font-semibold", count ? "text-psp-danger" : "text-psp-body")}
        >
          {formatCount(count)} {count === 1 ? "exception" : "exceptions"}
        </span>
        <span className="inline-flex items-center gap-1 text-note font-semibold text-primary">
          View details{" "}
          <ArrowRight
            size={15}
            aria-hidden="true"
            className="transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
          />
        </span>
      </div>
    </a>
  );
}

/** Allows a failed report read to be retried without leaving the page. */
export function ControlsUnavailable({ error }: { error: ServiceError }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <div aria-busy={pending}>
      <ReportProblem error={error} onRetry={() => startTransition(() => router.refresh())} />
    </div>
  );
}

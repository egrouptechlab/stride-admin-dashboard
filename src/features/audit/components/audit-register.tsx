"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  KeyRound,
  ListTree,
  ScrollText,
  ShieldAlert,
  UserSearch,
  X,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { dateSortValue, withSortValues, type SortValues } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { ExportButton } from "@/components/ui/export-button";
import { formatDateTime } from "@/lib/time";
import { loadAuditPageAction } from "../actions";
import { exportAuditAction } from "../export-actions";
import {
  actionLabel,
  actorLabel,
  entityLabel,
  type AuditEntryView,
  type AuditListQuery,
  type AuditPage,
} from "../model";
import { AuditEntryDetail } from "./entry-detail";

const columns: DataColumn<AuditEntryView>[] = [
  {
    id: "when",
    header: "When",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
  { id: "who", header: "Who", cell: (row) => actorLabel(row) },
  {
    id: "action",
    header: "Action",
    cell: (row) => <span className="font-semibold">{actionLabel(row.action)}</span>,
  },
  {
    id: "record",
    header: "Record",
    cell: (row) => (
      <span className="whitespace-nowrap">
        {entityLabel(row.entityType)}
        {row.entityId !== null && (
          <span className="font-mono text-psp-muted"> #{row.entityId}</span>
        )}
      </span>
    ),
  },
  { id: "merchant", header: "Merchant", cell: (row) => row.organisationName ?? "—" },
  {
    id: "changes",
    header: "Changes",
    cell: (row) => {
      const count = new Set([
        ...Object.keys(row.oldValues ?? {}),
        ...Object.keys(row.newValues ?? {}),
      ]).size;
      return (
        <span className="whitespace-nowrap text-psp-muted">
          {count ? `${count} field${count === 1 ? "" : "s"}` : "None"}
        </span>
      );
    },
  },
];

/** Sorts the rows on screen; the API pages the list in its own order and takes no sort. */
const SORT_VALUES: SortValues<AuditEntryView> = {
  when: (row) => dateSortValue(row.createdAt),
  action: (row) => actionLabel(row.action),
};
const sortable = withSortValues(SORT_VALUES, columns);

/**
 * The audit log (spec X-05): every back office write, newest first, filtered by person, action,
 * record and EAT days. Read-only; an opened row shows what changed.
 */
export function AuditRegister({
  initial,
  initialQuery,
  actorName,
  actions,
  canExport,
}: {
  initial: AuditPage;
  initialQuery: AuditListQuery;
  /** The person `initialQuery.userId` filters by, for its chip. */
  actorName: string | null;
  /** The action filter's choices. */
  actions: readonly string[];
  /** Whether the viewer may export the log (backoffice.report.view). */
  canExport: boolean;
}) {
  const list = usePagedList(initial, initialQuery, loadAuditPageAction);
  const [open, setOpen] = useState<number | null>(null);
  const { query } = list;
  const router = useRouter();
  const filtered = Boolean(query.action || query.fromDay || query.userId || query.entityType);
  const page = list.data as AuditPage;
  const { rows, sorting } = useClientSort(page.items, sortable);
  return (
    <RegisterLayout
      stats={[
        {
          icon: ScrollText,
          value: page.totals?.all ?? 0,
          label: "Entries",
          note: `${page.totals?.today ?? 0} today · ${page.totals?.last7Days ?? 0} in 7 days`,
        },
        {
          icon: ShieldAlert,
          value: page.totals?.accessChanges ?? 0,
          label: "Access changes",
          tone: "warning",
          note: "Users and roles, last 7 days",
        },
        {
          icon: KeyRound,
          value: page.totals?.apiClientEvents ?? 0,
          label: "API client events",
          tone: "info",
          note: "Keys created, rotated or revoked, last 7 days",
        },
        {
          icon: Building2,
          value: page.totals?.merchantChanges ?? 0,
          label: "Merchant changes",
          tone: "success",
          note: "Created, updated or KYB decided, last 7 days",
        },
      ]}
      toolbar={{
        filters: (
          <>
            {query.userId && (
              <Link
                href="/audit"
                className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-note font-semibold text-primary"
              >
                {actorName ?? `User #${query.userId}`}
                <X size={14} aria-label="Clear person filter" />
              </Link>
            )}
            <FilterSelect
              label="Action"
              value={query.action ?? ""}
              onChange={(value) => list.filter({ action: value || undefined })}
            >
              <option value="">All actions</option>
              {actions.map((action) => (
                <option key={action} value={action}>
                  {actionLabel(action)}
                </option>
              ))}
            </FilterSelect>
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="days in East Africa Time"
              busy={list.loading}
              onChange={(range) =>
                list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
              }
            />
          </>
        ),
        actions: (
          <ExportButton
            exportAction={() => exportAuditAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Audit log"
          columns={sortable}
          {...sorting}
          rows={rows}
          getRowId={(row) => row.id}
          loading={list.loading}
          error={list.error || undefined}
          filtered={filtered}
          onRetry={list.refresh}
          onRowOpen={(row) => setOpen((current) => (current === row.id ? null : row.id))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={`${actionLabel(row.action)} at ${formatDateTime(row.createdAt)}`}
              actions={[
                {
                  label: open === row.id ? "Hide changes" : "Show changes",
                  icon: ListTree,
                  onSelect: () => setOpen((current) => (current === row.id ? null : row.id)),
                },
                {
                  label: "Only this person",
                  icon: UserSearch,
                  disabled: row.userId === null,
                  onSelect: () => row.userId && router.push(`/audit?user_account_id=${row.userId}`),
                },
              ]}
            />
          )}
          renderExpanded={(row) => (open === row.id ? <AuditEntryDetail entry={row} /> : null)}
        />
      }
      pagination={
        <Pagination
          page={page.page}
          pageSize={page.pageSize as PageSize}
          totalItems={page.totalItems}
          onPageChange={(next) => list.filter({ page: next }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
        />
      }
    />
  );
}

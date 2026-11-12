"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CalendarDays,
  CalendarRange,
  ListTree,
  ScrollText,
  ShieldAlert,
  UserSearch,
  X,
} from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { formatDateTime } from "@/lib/time";
import { loadAuditPageAction } from "../actions";
import {
  AUDIT_ACTIONS,
  AUDIT_SORT_FIELDS,
  actionLabel,
  entityLabel,
  type AuditEntryView,
  type AuditListQuery,
  type AuditPage,
} from "../model";
import { ChangeList } from "./change-list";

const columns: DataColumn<AuditEntryView>[] = [
  {
    id: "when",
    header: "When",
    cell: (row) => <span className="whitespace-nowrap">{formatDateTime(row.createdAt)}</span>,
  },
  { id: "who", header: "Who", cell: (row) => row.userName ?? "System" },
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
];

/**
 * The audit log (spec X-05): every back office write, newest first, filtered by person, action,
 * record and EAT days. Read-only; an opened row shows what changed.
 */
export function AuditRegister({
  initial,
  initialQuery,
  actorName,
}: {
  initial: AuditPage;
  initialQuery: AuditListQuery;
  /** The person `initialQuery.userId` filters by, for its chip. */
  actorName: string | null;
}) {
  const list = usePagedList(initial, initialQuery, loadAuditPageAction);
  const [open, setOpen] = useState<number | null>(null);
  const { query } = list;
  const router = useRouter();
  const filtered = Boolean(query.action || query.fromDay || query.userId || query.entityType);
  const page = list.data as AuditPage;
  return (
    <RegisterLayout
      stats={[
        { icon: ScrollText, value: page.totals?.all ?? 0, label: "Entries" },
        { icon: CalendarDays, value: page.totals?.today ?? 0, label: "Today" },
        { icon: CalendarRange, value: page.totals?.last7Days ?? 0, label: "Last 7 days" },
        {
          icon: ShieldAlert,
          value: page.totals?.failedLogins7Days ?? 0,
          label: "Failed sign-ins (7 days)",
          tone: "danger",
        },
      ]}
      toolbar={{
        filters: (
          <>
            {query.userId && (
              <Link
                href="/audit"
                className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-[13px] font-semibold text-primary"
              >
                {actorName ?? `User #${query.userId}`}
                <X size={14} aria-label="Clear person filter" />
              </Link>
            )}
            <label>
              <span className="sr-only">Action</span>
              <select
                value={query.action ?? ""}
                onChange={(event) => list.filter({ action: event.target.value || undefined })}
                className={toolbarSelectClass}
              >
                <option value="">All actions</option>
                {AUDIT_ACTIONS.map((action) => (
                  <option key={action} value={action}>
                    {actionLabel(action)}
                  </option>
                ))}
              </select>
            </label>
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
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Audit log"
          columns={serverSortable(columns, Object.keys(AUDIT_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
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
          renderExpanded={(row) =>
            open === row.id ? (
              <div className="px-2 pb-2">
                <ChangeList before={row.oldValues} after={row.newValues} />
                {!row.oldValues && !row.newValues && (
                  <p className="text-[12.5px] text-psp-muted">
                    No values recorded for this action.
                  </p>
                )}
              </div>
            ) : null
          }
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
          hint="Open a row to see what changed"
        />
      }
    />
  );
}

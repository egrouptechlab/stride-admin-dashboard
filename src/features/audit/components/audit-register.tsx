"use client";
import { useState } from "react";
import Link from "next/link";
import { X } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { TableCard } from "@/components/data-table/table-card";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { filterSelectClass } from "@/components/ui/form-styles";
import type { PaginatedData } from "@/types/api";
import { formatDateTime } from "@/lib/time";
import { loadAuditPageAction } from "../actions";
import {
  AUDIT_ACTIONS,
  actionLabel,
  entityLabel,
  type AuditEntryView,
  type AuditListQuery,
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
  initial: PaginatedData<AuditEntryView>;
  initialQuery: AuditListQuery;
  /** The person `initialQuery.userId` filters by, for its chip. */
  actorName: string | null;
}) {
  const list = usePagedList(initial, initialQuery, loadAuditPageAction);
  const [open, setOpen] = useState<number | null>(null);
  const { query } = list;
  const filtered = Boolean(query.action || query.fromDay || query.userId || query.entityType);
  return (
    <TableCard
      title="Audit log"
      subtitle="Every change made through the back office. Rows are never edited or deleted."
      filters={
        <>
          {query.userId && (
            <Link
              href="/audit"
              className="inline-flex h-10 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-[13px] font-semibold text-primary"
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
              className={filterSelectClass}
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
      }
      footer={
        <Pagination
          page={list.data.page}
          pageSize={list.data.pageSize as PageSize}
          totalItems={list.data.totalItems}
          onPageChange={(page) => list.filter({ page }, false)}
          onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          hint="Open a row to see what changed"
        />
      }
    >
      <DataTable
        framed={false}
        look="modern"
        label="Audit log"
        columns={columns}
        rows={list.data.items}
        getRowId={(row) => row.id}
        loading={list.loading}
        error={list.error || undefined}
        filtered={filtered}
        onRetry={list.refresh}
        onRowOpen={(row) => setOpen((current) => (current === row.id ? null : row.id))}
        rowOpenLabel={(row) =>
          `Show changes for ${actionLabel(row.action)} at ${formatDateTime(row.createdAt)}`
        }
        renderExpanded={(row) =>
          open === row.id ? (
            <div className="px-2 pb-2">
              <ChangeList before={row.oldValues} after={row.newValues} />
              {!row.oldValues && !row.newValues && (
                <p className="text-[12.5px] text-psp-muted">No values recorded for this action.</p>
              )}
            </div>
          ) : null
        }
      />
    </TableCard>
  );
}

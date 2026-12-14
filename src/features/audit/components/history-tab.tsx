"use client";
import { TableState } from "@/components/data-table/table-state";
import { useRecordDetail } from "@/components/ui/use-record-detail";
import { formatDateTime } from "@/lib/time";
import { loadHistoryAction } from "../actions";
import { actionLabel, actorLabel, type AuditEntryView } from "../model";
import { ChangeList } from "./change-list";

/**
 * A record's History tab (spec X-05): every audit row about it, newest first, with who acted, when
 * (EAT) and what changed. Built from the same rows as the audit log, read with the record page's
 * own permission.
 */
export function HistoryTab({ entityType, entityId }: { entityType: string; entityId: number }) {
  const { data, error, loading, reload } = useRecordDetail(entityId, (id) =>
    loadHistoryAction(entityType, id)
  );
  if (loading || error || !data)
    return <TableState loading={loading} error={error || undefined} onRetry={reload} />;
  if (!data.length) return <p className="text-body text-psp-muted">No recorded changes yet.</p>;
  return (
    <ol className="flex flex-col gap-3">
      {data.map((entry: AuditEntryView) => (
        <li key={entry.id} className="rounded-xl border border-psp-line surface-card p-3.5">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="text-body font-semibold text-psp-ink">{actionLabel(entry.action)}</p>
            <time dateTime={entry.createdAt} className="text-note text-psp-muted">
              {formatDateTime(entry.createdAt)}
            </time>
          </div>
          <p className="text-note text-psp-body">
            {entry.userName || entry.apiClientName ? `By ${actorLabel(entry)}` : "By the system"}
            {entry.channel ? ` · ${entry.channel.replace("_", " ").toLowerCase()}` : ""}
          </p>
          <ChangeList before={entry.oldValues} after={entry.newValues} />
        </li>
      ))}
    </ol>
  );
}

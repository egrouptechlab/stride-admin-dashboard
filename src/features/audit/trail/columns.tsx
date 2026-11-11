import type { DataColumn } from "@/components/data-table/data-table";
import { withSortValues } from "@/components/data-table/sorting";
import type { AuditRow } from "../api";
import { auditSortValues, sourceLabel } from "../sort-values";

export { sourceLabel };

export const displayDate = (iso: string) =>
  new Date(iso).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short" });

/** The design colours actions by kind: creates green, edits blue, deletes red, exports amber. */
function actionTone(action: string) {
  if (/CREATE|UPLOAD|LOGIN/.test(action)) return "good";
  if (/DELETE|DEACTIVATE|WITHDRAW/.test(action)) return "crit";
  if (/EXPORT/.test(action)) return "warn";
  if (/VIEW|DOWNLOAD|REVEAL|LOGOUT/.test(action)) return "neutral";
  return "info";
}
const actionTones = {
  good: "bg-psp-success-soft text-psp-success",
  info: "bg-psp-info-soft text-psp-info",
  crit: "bg-psp-danger-soft text-psp-danger",
  warn: "bg-psp-warning-soft text-psp-warning",
  neutral: "bg-psp-neutral-soft text-psp-body",
};

/** Audit columns from the design: entity, action, source, performed by and when. */
export const auditColumns: DataColumn<AuditRow>[] = withSortValues(auditSortValues, [
  {
    id: "entity",
    header: "Entity",
    cell: (row) => (
      <span className="font-mono text-[13px] font-semibold">
        {row.entity_type ?? "system"}{" "}
        {row.entity_id ? <span className="text-psp-faint">#{row.entity_id}</span> : null}
      </span>
    ),
  },
  {
    id: "action",
    header: "Action",
    cell: (row) => (
      <span
        className={`rounded-md px-2 py-[3px] font-mono text-[11.5px] font-bold ${actionTones[actionTone(row.action)]}`}
      >
        {row.action}
      </span>
    ),
  },
  {
    id: "source",
    header: "Source",
    cell: (row) => (
      <span
        className={`rounded-full px-2.5 py-[3px] text-xs font-bold ${row.source === "KAFKA" ? "bg-psp-info-soft text-psp-info" : "bg-psp-neutral-soft text-psp-body"}`}
      >
        {sourceLabel(row.source)}
      </span>
    ),
  },
  {
    id: "actor",
    header: "Performed by",
    cell: (row) => (
      <span
        className={`whitespace-nowrap font-semibold ${row.performed_by_name ? "" : "text-psp-faint"}`}
      >
        {row.performed_by_name ?? "System (background job)"}
      </span>
    ),
  },
  {
    id: "when",
    header: "Performed at",
    cell: (row) => (
      <time
        dateTime={row.performed_at}
        className="whitespace-nowrap font-mono text-[13px] text-psp-body"
      >
        {displayDate(row.performed_at)}
      </time>
    ),
  },
]);

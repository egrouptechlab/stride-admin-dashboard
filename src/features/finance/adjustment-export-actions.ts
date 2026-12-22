"use server";
import type { ExportResult } from "@/components/ui/export-button";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { formatMoney } from "@/lib/money";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadAdjustmentsPageAction, loadReversalsPageAction } from "./adjustment-actions";
import {
  ADJUSTMENT_LOOKS,
  adjustmentLabel,
  type AdjustmentQuery,
  type AdjustmentRow,
  type EntryQuery,
} from "./adjustments";
import {
  csvReply,
  EXPORT_PAGE_SIZE,
  everyRow,
  mayExport,
  refusal,
  type ExportColumn,
} from "./service/export-rows";
import { createdByText, type EntryRow } from "./service/model";

const time = (value: string | null | undefined) => (value ? formatDateTime(value) : null);
const amount = (value: string, currency: string) => formatMoney(value, currency);

const ADJUSTMENT_COLUMNS: ExportColumn<AdjustmentRow>[] = [
  { label: "Adjustment", value: (row) => adjustmentLabel(row.id) },
  { label: "Reverses", value: (row) => (row.reversesEntryId ? `LE-${row.reversesEntryId}` : null) },
  { label: "Description", value: (row) => row.description },
  { label: "Corrects", value: (row) => row.sourceReference },
  { label: "Amount", value: (row) => amount(row.totalAmount, row.currency) },
  { label: "Currency", value: (row) => row.currency },
  { label: "Lines", value: (row) => row.lineCount },
  { label: "Prepared by", value: (row) => row.requestedBy.name },
  { label: "Prepared", value: (row) => time(row.createdAt) },
  { label: "Decision", value: (row) => statusLook(ADJUSTMENT_LOOKS, row.status).label },
  { label: "Decided by", value: (row) => row.decidedBy?.name ?? null },
  { label: "Decided", value: (row) => time(row.decidedAt) },
  { label: "Decision reason", value: (row) => row.decisionReason },
  { label: "Ledger entry", value: (row) => (row.ledgerEntryId ? `LE-${row.ledgerEntryId}` : null) },
];

const REVERSAL_COLUMNS: ExportColumn<EntryRow>[] = [
  { label: "Reversal", value: (row) => `LE-${row.journalEntryId}` },
  { label: "Source reference", value: (row) => row.sourceReference },
  { label: "Reverses", value: (row) => (row.reversesEntryId ? `LE-${row.reversesEntryId}` : null) },
  { label: "Amount", value: (row) => amount(row.totalAmount, row.currency) },
  { label: "Currency", value: (row) => row.currency },
  { label: "Posted by", value: (row) => createdByText(row.createdBy) },
  { label: "Posted", value: (row) => (row.createdAt ? time(row.createdAt) : null) },
];

export async function exportAdjustmentsAction(query: AdjustmentQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("adjustments");
  const gathered = await everyRow<AdjustmentRow>("adjustments", (page) =>
    loadAdjustmentsPageAction({ ...query, page, pageSize: EXPORT_PAGE_SIZE }).then((reply) =>
      reply.success && reply.data
        ? { success: true as const, records: reply.data.items, totalRecords: reply.data.totalItems }
        : { success: false as const, message: reply.message }
    )
  );
  return csvReply("adjustments", ADJUSTMENT_COLUMNS, gathered);
}

export async function exportReversalsAction(query: EntryQuery): Promise<ExportResult> {
  if (!(await mayExport([PERMISSIONS.ledgerView]))) return refusal("reversals");
  const gathered = await everyRow<EntryRow>("reversals", (page) =>
    loadReversalsPageAction({
      fromDay: query.fromDay,
      toDay: query.toDay,
      page,
      pageSize: EXPORT_PAGE_SIZE,
    }).then((reply) =>
      reply.success && reply.data
        ? { success: true as const, records: reply.data.items, totalRecords: reply.data.totalItems }
        : { success: false as const, message: reply.message }
    )
  );
  return csvReply("reversals", REVERSAL_COLUMNS, gathered);
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CircleCheck, Clock, Plus, Undo2, XCircle } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { buttonVariants } from "@/components/ui/button";
import { ExportButton } from "@/components/ui/export-button";
import { Money } from "@/components/ui/money";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { loadAdjustmentsPageAction, loadReversalsPageAction } from "../adjustment-actions";
import { exportAdjustmentsAction, exportReversalsAction } from "../adjustment-export-actions";
import {
  ADJUSTMENT_LOOKS,
  NEW_ADJUSTMENT_HREF,
  adjustmentHref,
  adjustmentLabel,
  type AdjustmentPage,
  type AdjustmentQuery,
  type AdjustmentRow,
  type EntryQuery,
  type Page,
} from "../adjustments";
import { createdByText, entryHref, type EntryRow } from "../service/model";

export type AdjustmentView = "PENDING_APPROVAL" | "POSTED" | "REJECTED" | "REVERSALS";

const viewHref = (view: AdjustmentView) =>
  view === "PENDING_APPROVAL"
    ? "/finance/adjustments"
    : `/finance/adjustments?view=${view.toLowerCase()}`;

/** The four tabs: three adjustment statuses and the reversals posted. Each is its own URL. */
function Tabs({ view, totals }: { view: AdjustmentView; totals: Record<string, number> }) {
  const router = useRouter();
  return (
    <SegmentedFilter
      label="Adjustments"
      value={view}
      onChange={(value) => router.push(viewHref(value as AdjustmentView))}
      options={[
        {
          value: "PENDING_APPROVAL",
          label: "Waiting for approval",
          count: totals.PENDING_APPROVAL,
        },
        { value: "POSTED", label: "Posted", count: totals.POSTED },
        { value: "REJECTED", label: "Rejected", count: totals.REJECTED },
        { value: "REVERSALS", label: "Reversals" },
      ]}
    />
  );
}

/** The page's create action, for holders of `backoffice.ledger.adjust`. */
export function NewAdjustmentButton() {
  return (
    <Link href={NEW_ADJUSTMENT_HREF} className={buttonVariants()}>
      <Plus aria-hidden />
      New adjustment
    </Link>
  );
}

const adjustmentColumns: DataColumn<AdjustmentRow>[] = [
  {
    id: "adjustment",
    header: "Adjustment",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-note font-semibold">{adjustmentLabel(row.id)}</span>
        <span className="text-note text-psp-body">
          {row.reversesEntryId ? `Reverses LE-${row.reversesEntryId}: ` : ""}
          {row.payoutReturn ? "Payout return: " : ""}
          {row.description}
        </span>
      </span>
    ),
  },
  {
    id: "corrects",
    header: "Corrects",
    cell: (row) => <span className="font-mono text-note break-all">{row.sourceReference}</span>,
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => (
      <span className="flex flex-col items-end">
        <Money amount={row.totalAmount} currency={row.currency} className="font-semibold" />
        <span className="text-note text-psp-body">{row.lineCount} lines</span>
      </span>
    ),
  },
  {
    id: "prepared",
    header: "Prepared",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{row.requestedBy.name}</span>
        <span className="text-note text-psp-body">
          {row.status === "PENDING_APPROVAL"
            ? `Waiting ${formatUpdated(row.createdAt)}`
            : formatDateTime(row.createdAt)}
        </span>
      </span>
    ),
  },
  {
    id: "decision",
    header: "Decision",
    cell: (row) => {
      const look = statusLook(ADJUSTMENT_LOOKS, row.status);
      return (
        <span className="flex flex-col gap-0.5">
          <span>
            <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          </span>
          {row.decidedBy && (
            <span className="text-note text-psp-body">
              {row.decidedBy.name} · {formatDateTime(row.decidedAt!)}
            </span>
          )}
          {row.decisionReason && (
            <span className="text-note text-psp-body">“{row.decisionReason}”</span>
          )}
          {row.ledgerEntryId && (
            <Link
              href={entryHref(row.ledgerEntryId)}
              onClick={(event) => event.stopPropagation()}
              className="font-mono text-note text-primary hover:underline"
            >
              LE-{row.ledgerEntryId}
            </Link>
          )}
        </span>
      );
    },
  },
];

/**
 * FIN-06: adjustments waiting for a second person in Finance (oldest first), posted or rejected
 * (newest first). Only approval posts an adjustment to the ledger.
 */
export function AdjustmentsRegister({
  initial,
  initialQuery,
  canExport,
}: {
  initial: AdjustmentPage;
  initialQuery: AdjustmentQuery;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadAdjustmentsPageAction);
  const { query } = list;
  const page = list.data as AdjustmentPage;
  const totals = page.totals ?? {};
  const status = query.status ?? "PENDING_APPROVAL";
  return (
    <RegisterLayout
      stats={[
        {
          icon: Clock,
          value: totals.PENDING_APPROVAL ?? 0,
          label: "Waiting for approval",
          tone: "warning",
          active: status === "PENDING_APPROVAL",
        },
        {
          icon: CircleCheck,
          value: totals.POSTED ?? 0,
          label: "Posted",
          tone: "success",
          active: status === "POSTED",
        },
        {
          icon: XCircle,
          value: totals.REJECTED ?? 0,
          label: "Rejected",
          tone: "neutral",
          active: status === "REJECTED",
        },
      ]}
      tabs={<Tabs view={status} totals={totals} />}
      toolbar={{
        filters: (
          <DateRangePicker
            compact
            clearable
            value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
            hint="prepared on, East Africa Time"
            busy={list.loading}
            onChange={(range) =>
              list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
            }
          />
        ),
        actions: (
          <ExportButton
            exportAction={() => exportAdjustmentsAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Adjustments"
          columns={adjustmentColumns}
          rows={page.items}
          getRowId={(row) => String(row.id)}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(query.fromDay)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(adjustmentHref(row.id))}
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
          hint={status === "PENDING_APPROVAL" ? "Oldest waiting first" : "Newest first"}
        />
      }
    />
  );
}

const reversalColumns: DataColumn<EntryRow>[] = [
  {
    id: "entry",
    header: "Reversal",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-note font-semibold">LE-{row.journalEntryId}</span>
        <span className="text-note text-psp-body break-all">{row.sourceReference}</span>
      </span>
    ),
  },
  {
    id: "reverses",
    header: "Reverses",
    cell: (row) =>
      row.reversesEntryId ? (
        <Link
          href={entryHref(row.reversesEntryId)}
          onClick={(event) => event.stopPropagation()}
          className="font-mono text-note text-primary hover:underline"
        >
          LE-{row.reversesEntryId}
        </Link>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => (
      <Money amount={row.totalAmount} currency={row.currency} className="font-semibold" />
    ),
  },
  {
    id: "posted",
    header: "Posted",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{createdByText(row.createdBy)}</span>
        <span className="text-note text-psp-body">
          {row.createdAt ? formatDateTime(row.createdAt) : "—"}
        </span>
      </span>
    ),
  },
];

/** FIN-06: reversals posted, newest first; each links to the entry it reverses. */
export function ReversalsRegister({
  initial,
  initialQuery,
  totals,
  canExport,
}: {
  initial: Page<EntryRow>;
  initialQuery: EntryQuery;
  /** The adjustment tabs' counts. */
  totals: Record<string, number>;
  canExport: boolean;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadReversalsPageAction);
  const { query } = list;
  const page = list.data as Page<EntryRow>;
  return (
    <RegisterLayout
      stats={[
        { icon: Undo2, value: page.totalItems, label: "Reversals", tone: "neutral", active: true },
      ]}
      tabs={<Tabs view="REVERSALS" totals={totals} />}
      toolbar={{
        filters: (
          <DateRangePicker
            compact
            clearable
            value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
            hint="posted on, East Africa Time"
            busy={list.loading}
            onChange={(range) =>
              list.filter({ fromDay: range.from || undefined, toDay: range.to || undefined })
            }
          />
        ),
        actions: (
          <ExportButton
            exportAction={() => exportReversalsAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Reversals"
          columns={reversalColumns}
          rows={page.items}
          getRowId={(row) => String(row.journalEntryId)}
          loading={list.loading}
          error={list.error || undefined}
          filtered={Boolean(query.fromDay)}
          onRetry={list.refresh}
          onRowOpen={(row) => router.push(entryHref(row.journalEntryId))}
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
          hint="Newest first"
        />
      }
    />
  );
}

"use client";
import { useRouter } from "next/navigation";
import { Banknote, CircleCheck, ExternalLink, FileText, Lock, Undo2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Identifier } from "@/components/ui/identifier";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { loadHoldsAction } from "../actions";
import {
  entryHref,
  FORWARD_LOOKS,
  HOLD_KIND_LABELS,
  HOLD_LOOKS,
  label,
  payoutHref,
  type HoldRow,
  type HoldsQuery,
  type HoldsReport,
  type ServiceError,
} from "../model";
import { amountsTile } from "./figures";
import { Amount, ReportProblem, showTime, Status } from "./cells";
import { RefreshAction, useReportList, useTypedFilter } from "./parts";

const columns: DataColumn<HoldRow>[] = [
  {
    id: "hold",
    header: "Hold",
    pinned: true,
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono font-semibold text-psp-ink">H-{row.payoutHoldId}</span>
        <span className="text-note text-psp-muted">{label(HOLD_KIND_LABELS, row.holdKind)}</span>
      </span>
    ),
  },
  {
    id: "for",
    header: "For",
    cell: (row) =>
      row.payoutPublicId ? (
        <span className="flex flex-col gap-0.5">
          <span className="text-note text-psp-muted">Payout</span>
          <Identifier value={row.payoutPublicId} />
        </span>
      ) : row.receiptId ? (
        <span className="flex flex-col gap-0.5">
          <span className="text-note text-psp-muted">
            Receipt{row.caseId !== null ? ` · case #${row.caseId}` : ""}
          </span>
          <Identifier value={row.receiptId} />
        </span>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
  },
  {
    id: "organisation",
    header: "Organisation",
    cell: (row) =>
      row.organisationId !== null ? (
        <span className="font-mono">#{row.organisationId}</span>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Amount amount={row.amount} currency={row.currency} strong />,
  },
  {
    id: "status",
    header: "Status",
    cell: (row) => <Status looks={HOLD_LOOKS} value={row.status} />,
  },
  {
    id: "forward",
    header: "Forward to payout",
    cell: (row) => {
      if (!row.forwardStatus) return <span className="text-psp-muted">—</span>;
      const look = statusLook(FORWARD_LOOKS, row.forwardStatus);
      return (
        <span className="flex flex-col items-start gap-1">
          <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
          {row.forwardTries > 0 && (
            <span className="text-note text-psp-muted">
              {row.forwardTries} {row.forwardTries === 1 ? "try" : "tries"}
            </span>
          )}
        </span>
      );
    },
  },
  {
    id: "created",
    header: "Held since",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{showTime(row.createdAt)}</span>
        {row.status === "ACTIVE" && row.createdAt && (
          <span className="text-note text-psp-muted">{formatUpdated(row.createdAt)}</span>
        )}
      </span>
    ),
  },
  {
    id: "closed",
    header: "Closed",
    cell: (row) => <span className="whitespace-nowrap">{showTime(row.closedAt)}</span>,
  },
];

const STATUS_NAMES = { ACTIVE: "Held", CAPTURED: "Captured", RELEASED: "Released" } as const;

/**
 * Holds on money for payouts and suspense refunds in flight, live from the ledger. Held ones
 * show oldest first, so the ones waiting longest lead; closed ones newest first. A hold closes
 * when payout-service reports the outcome; this page never changes one.
 */
export function HoldsRegister({
  initial,
  initialError,
  initialQuery,
}: {
  initial: HoldsReport | null;
  initialError: ServiceError | null;
  initialQuery: HoldsQuery;
}) {
  const router = useRouter();
  const list = useReportList(initialQuery, initial, initialError, loadHoldsAction);
  const { query, data } = list;
  const [organisation, setOrganisation] = useTypedFilter(query.organisationId, (value) =>
    list.update({ organisationId: value })
  );
  const [currency, setCurrency] = useTypedFilter(query.currency, (value) =>
    list.update({ currency: value.toUpperCase() })
  );
  const totals = data?.totalsByStatus ?? {};
  const filtered = Boolean(
    query.holdKind || query.organisationId || query.currency || query.forwardStatus || query.fromDay
  );
  const amounts = amountsTile(data?.amountByCurrency, filtered);
  /** A status's count as the service sent it; a dash until the report has loaded. */
  const count = (status: string) => (data ? (totals[status] ?? 0) : "—");
  const open = (row: HoldRow) =>
    row.payoutPublicId
      ? router.push(payoutHref(row.payoutPublicId))
      : row.reserveEntryId !== null && router.push(entryHref(row.reserveEntryId));

  return (
    <RegisterLayout
      stats={[
        {
          icon: Lock,
          label: "Held now",
          value: count("ACTIVE"),
          tone: "warning",
          active: query.status === "ACTIVE",
          note: "Every hold, whatever the filters",
        },
        { icon: CircleCheck, label: "Captured", value: count("CAPTURED"), tone: "success" },
        { icon: Undo2, label: "Released", value: count("RELEASED"), tone: "neutral" },
        {
          icon: Banknote,
          label: `${STATUS_NAMES[query.status]} amount`,
          value: amounts.value,
          note: amounts.note,
          tone: query.status === "ACTIVE" ? "warning" : "neutral",
        },
      ]}
      tabs={
        <SegmentedFilter
          label="Hold status"
          value={query.status}
          onChange={(value) => list.update({ status: value as HoldsQuery["status"] })}
          options={[
            { value: "ACTIVE", label: "Held", count: totals.ACTIVE },
            { value: "CAPTURED", label: "Captured", count: totals.CAPTURED },
            { value: "RELEASED", label: "Released", count: totals.RELEASED },
          ]}
        />
      }
      banner={
        list.error ? (
          <ReportProblem error={list.error} onRetry={() => list.load(query)} />
        ) : undefined
      }
      toolbar={{
        filters: (
          <>
            <FilterSelect
              label="Kind"
              value={query.holdKind}
              onChange={(value) => list.update({ holdKind: value })}
            >
              <option value="">Any kind</option>
              {Object.entries(HOLD_KIND_LABELS).map(([value, name]) => (
                <option key={value} value={value}>
                  {name}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Forward"
              value={query.forwardStatus}
              onChange={(value) => list.update({ forwardStatus: value })}
            >
              <option value="">Any forward state</option>
              {Object.entries(FORWARD_LOOKS).map(([value, look]) => (
                <option key={value} value={value}>
                  {look.label}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Organisation"
              value={organisation}
              onChange={(value) => setOrganisation(value.replace(/\D/g, ""))}
              placeholder="Organisation ID"
              inputMode="numeric"
              maxLength={18}
              mono
              className="w-44"
            />
            <ToolbarInput
              label="Currency"
              value={currency}
              onChange={(value) => setCurrency(value.replace(/[^a-z]/gi, "").toUpperCase())}
              placeholder="Currency"
              maxLength={3}
              mono
              className="w-32"
            />
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              hint="held on, East Africa Time"
              maxDays={366}
              busy={list.pending}
              onChange={(range) => list.update({ fromDay: range.from, toDay: range.to })}
            />
          </>
        ),
        actions: <RefreshAction onClick={() => list.load(query)} busy={list.pending} />,
      }}
      table={
        <DataTable
          framed={false}
          look="modern"
          label="Holds"
          columns={columns}
          rows={data?.page.records ?? []}
          getRowId={(row) => row.payoutHoldId}
          loading={list.pending && !data}
          error={!data && list.error ? "Holds could not be loaded." : undefined}
          filtered={filtered}
          onRetry={() => list.load(query)}
          empty={{
            title: `No ${STATUS_NAMES[query.status].toLowerCase()} holds`,
            body: "Holds appear when a payout or a suspense refund reserves money.",
          }}
          onRowOpen={open}
          rowOpenLabel={(row) => `Open hold H-${row.payoutHoldId}`}
          rowActions={(row) => (
            <RowActions
              label={`Hold H-${row.payoutHoldId}`}
              actions={holdActions(row, router.push)}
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
            totalItems={data.page.totalRecords}
            onPageChange={(page) => list.load({ ...query, page })}
            onPageSizeChange={(pageSize) => list.update({ pageSize })}
            hint={query.status === "ACTIVE" ? "Oldest held first" : "Newest first"}
          />
        )
      }
    />
  );
}

function holdActions(row: HoldRow, go: (href: string) => void): RowAction[] {
  const actions: RowAction[] = [];
  if (row.payoutPublicId)
    actions.push({
      label: "Open its payout",
      icon: ExternalLink,
      onSelect: () => go(payoutHref(row.payoutPublicId!)),
    });
  if (row.reserveEntryId !== null)
    actions.push({
      label: "Open the reserve entry",
      icon: FileText,
      onSelect: () => go(entryHref(row.reserveEntryId!)),
    });
  if (row.closingEntryId !== null)
    actions.push({
      label: row.status === "CAPTURED" ? "Open the capture entry" : "Open the release entry",
      icon: FileText,
      onSelect: () => go(entryHref(row.closingEntryId!)),
    });
  return actions;
}

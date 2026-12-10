"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Banknote, CircleCheck, ExternalLink, FileText, Lock, Undo2 } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { ListPeriodBar } from "@/components/dashboard/list-period-bar";
import { eatToday } from "@/lib/time";
import { formatCount } from "@/features/collections/service/model";
import { RowActions, type RowAction } from "@/components/data-table/row-actions";
import { ExportButton } from "@/components/ui/export-button";
import { Identifier } from "@/components/ui/identifier";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { statusLook } from "@/lib/status";
import { loadHoldsAction } from "../actions";
import { exportHoldsAction } from "../export-actions";
import {
  entryHref,
  FORWARD_LOOKS,
  HOLD_KIND_LABELS,
  HOLD_LOOKS,
  label,
  MAX_PERIOD_DAYS,
  payoutHref,
  type HoldRow,
  type HoldsQuery,
  type HoldsReport,
  type ServiceError,
} from "../model";
import { amountsTile } from "./figures";
import { Amount, NamedRef, Plain, ReportProblem, Status, TimeCell } from "./cells";
import { FinanceList, useReportList, useTypedFilter } from "./parts";

/** The hold rows, one value to a cell. */
const columns: DataColumn<HoldRow>[] = [
  {
    id: "hold",
    header: "Hold",
    pinned: true,
    cell: (row) => (
      <span className="font-mono font-semibold text-psp-ink">H-{row.payoutHoldId}</span>
    ),
  },
  {
    id: "kind",
    header: "Kind",
    cell: (row) => <Plain value={label(HOLD_KIND_LABELS, row.holdKind)} />,
  },
  {
    id: "payout",
    header: "Payout ID",
    cell: (row) =>
      row.payoutPublicId ? <Identifier value={row.payoutPublicId} /> : <Plain value={null} />,
  },
  {
    id: "receipt",
    header: "Receipt ID",
    cell: (row) => (row.receiptId ? <Identifier value={row.receiptId} /> : <Plain value={null} />),
  },
  {
    id: "case",
    header: "Suspense case",
    cell: (row) => <Plain value={row.caseId !== null ? `#${row.caseId}` : null} mono />,
  },
  {
    id: "organisation",
    header: "Merchant",
    cell: (row) => <NamedRef name={row.merchantName} reference={row.organisationId} />,
  },
  {
    id: "payoutAccount",
    header: "Paid from",
    cell: (row) => <NamedRef name={row.payoutAccountName} reference={row.payoutAccountId} />,
  },
  {
    id: "paybill",
    header: "Refund paybill",
    cell: (row) => <Plain value={row.paybillShortcode} mono />,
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
      if (!row.forwardStatus) return <Plain value={null} />;
      const look = statusLook(FORWARD_LOOKS, row.forwardStatus);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
  },
  {
    id: "tries",
    header: "Forward tries",
    className: "text-right",
    cell: (row) => <span className="figures text-psp-ink">{formatCount(row.forwardTries)}</span>,
  },
  {
    id: "created",
    header: "Held since",
    cell: (row) => <TimeCell value={row.createdAt} />,
  },
  {
    id: "closed",
    header: "Closed",
    cell: (row) => <TimeCell value={row.closedAt} />,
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
  canExport,
}: {
  initial: HoldsReport | null;
  initialError: ServiceError | null;
  initialQuery: HoldsQuery;
  canExport: boolean;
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
  const [today] = useState(() => eatToday());
  const totals = data?.totalsByStatus ?? {};
  const filtered = Boolean(
    query.holdKind || query.organisationId || query.currency || query.forwardStatus || query.fromDay
  );
  const amounts = amountsTile(data?.amountByCurrency, filtered);
  /** A status's count as the service sent it; a dash until the report has loaded. */
  const count = (status: string) => (data ? formatCount(totals[status] ?? 0) : "—");
  const open = (row: HoldRow) =>
    row.payoutPublicId
      ? router.push(payoutHref(row.payoutPublicId))
      : row.reserveEntryId !== null && router.push(entryHref(row.reserveEntryId));

  return (
    <FinanceList
      label="Holds"
      busy={list.pending}
      period={
        <ListPeriodBar
          range={{ fromDay: query.fromDay, toDay: query.toDay }}
          today={today}
          onChange={(range) => list.update(range)}
          onRefresh={() => list.load(query)}
          busy={list.pending}
          all="All holds"
          caption="Live from the ledger · EAT days, by when the money was held"
          hint="held on, East Africa Time"
          maxDays={MAX_PERIOD_DAYS}
        />
      }
      figures={[
        {
          id: "held",
          icon: Lock,
          hue: "amber",
          label: "Held now",
          value: count("ACTIVE"),
          note: "Any filters",
        },
        {
          id: "captured",
          icon: CircleCheck,
          hue: "teal",
          label: "Captured",
          value: count("CAPTURED"),
        },
        { id: "released", icon: Undo2, hue: "grey", label: "Released", value: count("RELEASED") },
        {
          id: "amount",
          icon: Banknote,
          hue: "blue",
          label: `${STATUS_NAMES[query.status]} amount`,
          value: amounts.value,
          note: amounts.note,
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
          </>
        ),
        actions: (
          <ExportButton
            exportAction={() => exportHoldsAction(query)}
            disabled={!canExport}
            iconOnly
          />
        ),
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

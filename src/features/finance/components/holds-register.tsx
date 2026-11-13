"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Banknote, CircleCheck, Clock, ExternalLink, Lock, Undo2, X } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { FilterSelect } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { RowActions } from "@/components/data-table/row-actions";
import { serverSortable } from "@/components/data-table/sorting";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { Money } from "@/components/ui/money";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { formatUpdated } from "@/lib/format";
import { statusLook } from "@/lib/status";
import { formatDateTime } from "@/lib/time";
import { PAYOUT_LOOKS } from "@/features/payouts/model";
import { loadHoldsPageAction } from "../actions";
import { HOLD_LOOKS, HOLD_SORT_FIELDS, type Hold, type HoldPage, type HoldQuery } from "../model";

const payoutHref = (publicId: string) => `/payouts/list/${encodeURIComponent(publicId)}`;

const columns: DataColumn<Hold>[] = [
  {
    id: "hold",
    header: "Hold · merchant",
    cell: (row) => (
      <span className="flex flex-col">
        <span className="font-mono text-[13px]">{row.holdReference}</span>
        <span className="text-[12.5px] text-psp-body">{row.merchantName}</span>
      </span>
    ),
  },
  {
    id: "amount",
    header: "Amount",
    className: "text-right",
    cell: (row) => <Money amount={row.amount} currency={row.currency} className="font-semibold" />,
  },
  {
    id: "payout",
    header: "Payout",
    cell: (row) =>
      row.payout ? (
        <span className="flex flex-col gap-0.5">
          <Link
            href={payoutHref(row.payout.publicId)}
            onClick={(event) => event.stopPropagation()}
            className="font-mono text-[13px] text-primary hover:underline"
          >
            {row.payout.clientReference}
          </Link>
          <span>
            <StatusBadge tone={statusLook(PAYOUT_LOOKS, row.payout.status).tone}>
              {statusLook(PAYOUT_LOOKS, row.payout.status).label}
            </StatusBadge>
          </span>
        </span>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
  },
  {
    id: "status",
    header: "Hold",
    cell: (row) => {
      const look = statusLook(HOLD_LOOKS, row.status);
      return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
    },
  },
  {
    id: "created",
    header: "Held since",
    cell: (row) => (
      <span className="flex flex-col whitespace-nowrap">
        <span>{formatDateTime(row.createdAt)}</span>
        {row.status === "ACTIVE" && (
          <span className="text-[12.5px] text-psp-body">{formatUpdated(row.createdAt)}</span>
        )}
      </span>
    ),
  },
  {
    id: "expires",
    header: "Expires",
    cell: (row) =>
      row.expired ? (
        <span className="font-semibold whitespace-nowrap text-psp-danger">
          Past expiry · {formatDateTime(row.expiresAt!)}
        </span>
      ) : row.expiresAt ? (
        <span className="whitespace-nowrap">{formatDateTime(row.expiresAt)}</span>
      ) : (
        <span className="text-psp-muted">—</span>
      ),
  },
];

/**
 * FIN-05: holds on merchants' money for payouts in flight, oldest first. A hold closes only when
 * its payout is paid (capture) or fails (release); an old one is chased through its payout.
 */
export function HoldsRegister({
  initial,
  initialQuery,
  merchantName,
}: {
  initial: HoldPage;
  initialQuery: HoldQuery;
  /** The merchant `initialQuery.merchantId` filters by, for its chip. */
  merchantName?: string;
}) {
  const router = useRouter();
  const list = usePagedList(initial, initialQuery, loadHoldsPageAction);
  const { query } = list;
  const page = list.data as HoldPage;
  const totals = page.totals ?? {};
  const status = query.status ?? "ACTIVE";
  const filtered = Boolean(query.merchantId || query.expired || query.fromDay);
  return (
    <RegisterLayout
      stats={[
        {
          icon: Lock,
          value: totals.ACTIVE ?? 0,
          label: "Held now",
          tone: "warning",
          active: status === "ACTIVE",
        },
        { icon: CircleCheck, value: totals.CAPTURED ?? 0, label: "Captured", tone: "success" },
        { icon: Undo2, value: totals.RELEASED ?? 0, label: "Released", tone: "neutral" },
      ]}
      money={{
        filtered,
        items: [
          {
            icon: Banknote,
            label: status === "ACTIVE" ? "Held" : status === "CAPTURED" ? "Captured" : "Released",
            sums: page.money.held,
            noun: "holds",
            tone: status === "ACTIVE" ? "warning" : "neutral",
          },
        ],
      }}
      tabs={
        <SegmentedFilter
          label="Hold status"
          value={status}
          onChange={(value) => list.filter({ status: value as HoldQuery["status"] })}
          options={[
            { value: "ACTIVE", label: "Held", count: totals.ACTIVE },
            { value: "CAPTURED", label: "Captured", count: totals.CAPTURED },
            { value: "RELEASED", label: "Released", count: totals.RELEASED },
          ]}
        />
      }
      toolbar={{
        filters: (
          <>
            {query.merchantId && (
              <button
                type="button"
                onClick={() => list.filter({ merchantId: undefined })}
                className="inline-flex h-11 items-center gap-1.5 rounded-[10px] border border-psp-brand-line bg-psp-brand-soft px-3 text-[13px] font-semibold text-primary"
              >
                {merchantName ?? `Merchant #${query.merchantId}`}
                <X size={14} aria-label="Clear merchant filter" />
              </button>
            )}
            {status === "ACTIVE" && (
              <FilterSelect
                label="Expiry"
                value={query.expired ? "yes" : ""}
                onChange={(value) => list.filter({ expired: value === "yes" || undefined })}
              >
                <option value="">Every hold</option>
                <option value="yes">Past expiry only</option>
              </FilterSelect>
            )}
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay ?? "", to: query.toDay ?? "" }}
              hint="held on, East Africa Time"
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
          label="Holds"
          columns={serverSortable(columns, Object.keys(HOLD_SORT_FIELDS))}
          sort={query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={page.items}
          getRowId={(row) => String(row.id)}
          loading={list.loading}
          error={list.error || undefined}
          filtered={filtered}
          onRetry={list.refresh}
          onRowOpen={(row) => row.payout && router.push(payoutHref(row.payout.publicId))}
          openButton={false}
          rowActions={(row) => (
            <RowActions
              label={row.holdReference}
              actions={
                row.payout
                  ? [
                      {
                        label: "Open its payout",
                        icon: ExternalLink,
                        onSelect: () => router.push(payoutHref(row.payout!.publicId)),
                      },
                      ...(row.status === "ACTIVE"
                        ? [
                            {
                              label: "Chase it in Needing attention",
                              icon: Clock,
                              onSelect: () => router.push("/payouts/attention"),
                            },
                          ]
                        : []),
                    ]
                  : []
              }
            />
          )}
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
          hint={status === "ACTIVE" ? "Oldest held first" : "Newest first"}
        />
      }
    />
  );
}

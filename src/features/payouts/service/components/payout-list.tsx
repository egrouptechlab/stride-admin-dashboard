"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  BanknoteArrowUp,
  CircleCheck,
  CircleHelp,
  CircleX,
  Copy,
  Database,
  ExternalLink,
  Hourglass,
} from "lucide-react";
import { PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { DataTable } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar, ToolbarInput } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { DateRangePicker } from "@/components/portal/date-range-picker";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import { formatCount } from "@/features/collections/service/model";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import type { ServiceError } from "@/features/collections/service/model";
import {
  DESTINATION_LABELS,
  DESTINATION_TYPES,
  PAYOUT_STATUS_LOOKS,
  PAYOUT_STATUSES,
  PAYOUT_TYPE_LABELS,
  PAYOUT_TYPES,
  payoutHref,
  payoutListHref,
  type PayoutPage,
  type PayoutQuery,
  type PayoutRow,
} from "../model";
import { payoutColumns } from "./parts";

/** The cards' counts for the current filters (status aside); null where a count failed. */
export interface PayoutCounts {
  total: number | null;
  open: number | null;
  success: number | null;
  failed: number | null;
  unknown: number | null;
}

const show = (value: number | null) => (value === null ? "—" : formatCount(value));

/**
 * Every merchant's payouts, live from payout-service (`GET /ops/payouts`), laid out like Payment
 * requests: the period on top, the figures, the filters, then the table. The service filters and
 * pages, so the URL carries the filters and links can be shared; sorting orders the page on
 * screen. Days are EAT, as the service bounds them.
 */
export function PayoutList({
  page,
  error,
  query,
  counts,
}: {
  page: PayoutPage<PayoutRow> | null;
  error: ServiceError | null;
  query: PayoutQuery;
  counts: PayoutCounts;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [reference, setReference] = useState(query.merchantTransactionId);
  const [merchant, setMerchant] = useState(query.merchantId);
  const [account, setAccount] = useState(query.payoutAccountIdentifier);
  const sorted = useClientSort(page?.records ?? [], payoutColumns);
  const choice = useColumnChoice("Payouts", payoutColumns);
  const nextSize = useRef<number | null>(null);
  const filtered = Boolean(
    query.status ||
    query.destinationType ||
    query.payoutType ||
    query.merchantId ||
    query.payoutAccountIdentifier ||
    query.merchantTransactionId ||
    query.fromDay
  );

  const go = (change: Partial<PayoutQuery>) =>
    startTransition(() => router.replace(payoutListHref({ ...query, page: 1, ...change })));

  // Typed filters apply when typing pauses; the service does the matching.
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typed = (change: Partial<PayoutQuery>) => {
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => go(change), 450);
  };
  useEffect(
    () => () => {
      if (typing.current) clearTimeout(typing.current);
    },
    []
  );

  return (
    <div className="flex flex-col gap-4">
      <PeriodBar
        groupLabel="Submitted between"
        icon={Database}
        label={query.fromDay ? `${query.fromDay} to ${query.toDay}` : "All dates"}
        against=""
        caption="All merchants · EAT days"
        controls={
          <div className="flex flex-wrap items-center gap-2">
            <DateRangePicker
              compact
              clearable
              value={{ from: query.fromDay, to: query.toDay }}
              onChange={(range) => go({ fromDay: range.from, toDay: range.to })}
              hint="the day each payout was submitted (EAT)"
              busy={pending}
            />
            <RefreshButton onClick={() => startTransition(() => router.refresh())} busy={pending} />
          </div>
        }
      />
      <PeriodStatement
        label="Payout figures"
        figures={[
          {
            id: "all",
            icon: BanknoteArrowUp,
            hue: "blue",
            label: "All payouts",
            value: show(counts.total),
            note: "Matching the filters below, any status",
          },
          {
            id: "success",
            icon: CircleCheck,
            hue: "teal",
            label: "Paid",
            value: show(counts.success),
            note: "The provider confirmed payment",
          },
          {
            id: "open",
            icon: Hourglass,
            hue: "amber",
            label: "In flight",
            value: show(counts.open),
            note: "Pending or submitted, no answer yet",
          },
          {
            id: "failed",
            icon: CircleX,
            hue: "red",
            label: "Failed",
            value: show(counts.failed),
            note: "Refused by the provider",
            warn: Boolean(counts.failed),
          },
          {
            id: "unknown",
            icon: CircleHelp,
            hue: "orange",
            label: "Outcome unknown",
            value: show(counts.unknown),
            note: "Needs reconciling before any retry",
            warn: Boolean(counts.unknown),
          },
        ]}
      />
      <ListToolbar
        search={{
          value: reference,
          onChange: (value) => {
            setReference(value);
            typed({ merchantTransactionId: value.trim() });
          },
          label: "Find a payout by the merchant's transaction ID",
          placeholder: "Merchant transaction ID",
        }}
        actions={choice.menu}
        filters={
          <>
            <FilterSelect
              label="Status"
              value={query.status}
              onChange={(value) => go({ status: value })}
            >
              <option value="">Any status</option>
              {PAYOUT_STATUSES.map((value) => (
                <option key={value} value={value}>
                  {statusLook(PAYOUT_STATUS_LOOKS, value).label}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Type"
              value={query.payoutType}
              onChange={(value) => go({ payoutType: value })}
            >
              <option value="">Any type</option>
              {PAYOUT_TYPES.map((value) => (
                <option key={value} value={value}>
                  {PAYOUT_TYPE_LABELS[value]}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect
              label="Paid to"
              value={query.destinationType}
              onChange={(value) => go({ destinationType: value })}
            >
              <option value="">Any destination</option>
              {DESTINATION_TYPES.map((value) => (
                <option key={value} value={value}>
                  {DESTINATION_LABELS[value]}
                </option>
              ))}
            </FilterSelect>
            <ToolbarInput
              label="Merchant ID"
              value={merchant}
              onChange={(value) => {
                setMerchant(value);
                const id = value.trim();
                if (id === "" || /^\d{1,18}$/.test(id)) typed({ merchantId: id });
              }}
              inputMode="numeric"
              maxLength={18}
              mono
              className="w-36"
            />
            <ToolbarInput
              label="Source account"
              value={account}
              onChange={(value) => {
                setAccount(value);
                typed({ payoutAccountIdentifier: value.trim() });
              }}
              inputMode="numeric"
              maxLength={60}
              mono
              className="w-48"
            />
          </>
        }
      />
      {error && <ServiceErrorNotice error={error} onRetry={() => router.refresh()} />}
      <section
        aria-label="Payouts"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={choice.visible}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => row.payoutId}
          label="Payouts"
          error={!page && error ? "The payouts could not be loaded." : undefined}
          onRetry={() => router.refresh()}
          filtered={filtered}
          empty={{
            title: "No payouts",
            body: "No merchant has sent a payout through payout-service yet.",
          }}
          onRowOpen={(row) => router.push(payoutHref(row.payoutId))}
          rowOpenLabel={(row) => `Open payout ${row.merchantTransactionId ?? row.payoutId}`}
          rowActions={(row) => (
            <RowActions
              label={row.merchantTransactionId ?? row.payoutId}
              actions={[
                {
                  label: "Open payout",
                  icon: ExternalLink,
                  onSelect: () => router.push(payoutHref(row.payoutId)),
                },
                {
                  label: "Copy payout ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.payoutId),
                },
              ]}
            />
          )}
          framed={false}
          look="modern"
        />
        {page && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={query.size as PageSize}
              totalItems={page.total}
              hint="Sorting a column orders this page only"
              // A size change also asks for page 1: carry the new size into that navigation.
              onPageChange={(to) => {
                const next = { ...query, page: to, size: nextSize.current ?? query.size };
                nextSize.current = null;
                startTransition(() => router.replace(payoutListHref(next)));
              }}
              onPageSizeChange={(to) => {
                nextSize.current = to;
              }}
            />
          </div>
        )}
      </section>
    </div>
  );
}

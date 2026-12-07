"use client";
import { useRef, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CircleHelp, Clock, Copy, ListChecks, Store } from "lucide-react";
import { PeriodBar, RefreshButton } from "@/components/dashboard/dashboard-parts";
import { PeriodStatement } from "@/components/dashboard/period-statement";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { DataTable } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { cn } from "@/lib/utils";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { formatCount, type ServiceError } from "@/features/collections/service/model";
import { showPayoutTime, type PayoutPage, type PayoutRow } from "../model";
import { payoutColumns } from "./parts";

/** The worklist's URL for a page and size. */
export const unknownHref = (page: number, size: number) => {
  const params = new URLSearchParams();
  if (page > 1) params.set("page", String(page));
  if (size !== 25) params.set("size", String(size));
  const text = params.toString();
  return `/payouts/unknown${text ? `?${text}` : ""}`;
};

/**
 * Payouts stuck with an UNKNOWN provider outcome (`GET /ops/payouts/unknown`), across every
 * merchant, oldest first: the ops worklist. Each needs reconciling with the provider before
 * anyone retries it, or the recipient could be paid twice. The service has no detail route for
 * other organisations' payouts, so rows here don't open.
 */
export function UnknownPayouts({
  page,
  error,
  size,
}: {
  page: PayoutPage<PayoutRow> | null;
  error: ServiceError | null;
  size: number;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const columns = useColumnChoice("unknown-payouts", payoutColumns);
  const sorted = useClientSort(page?.records ?? [], columns.visible);
  const nextSize = useRef<number | null>(null);
  const rows = page?.records ?? [];
  const oldest = rows.find((row) => row.submittedAt)?.submittedAt ?? null;
  const merchants = new Set(rows.map((row) => row.merchantTradingName ?? row.merchantId));

  return (
    <div className="flex flex-col gap-4">
      <PeriodBar
        groupLabel="Worklist"
        icon={ListChecks}
        label="Every unresolved payout"
        against=""
        caption="Every merchant · check each with the provider before any retry"
        controls={
          <RefreshButton onClick={() => startTransition(() => router.refresh())} busy={pending} />
        }
      />
      <PeriodStatement
        label="Unknown outcome figures"
        figures={[
          {
            id: "all",
            icon: CircleHelp,
            hue: "red",
            label: "Outcome unknown",
            value: page ? formatCount(page.total) : "—",
            note: "Across every merchant",
            warn: Boolean(page?.total),
          },
          {
            id: "oldest",
            icon: Clock,
            hue: "amber",
            label: "Waiting longest",
            value: showPayoutTime(oldest),
            note: "Submitted; first on the list",
          },
          {
            id: "merchants",
            icon: Store,
            hue: "violet",
            label: "Merchants affected, this page",
            value: page ? formatCount(merchants.size) : "—",
            note: "Their recipients may be waiting",
          },
        ]}
      />
      {columns.menu && <div className="flex justify-end">{columns.menu}</div>}
      {error && <ServiceErrorNotice error={error} onRetry={() => router.refresh()} />}
      <section
        aria-label="Payouts with an unknown outcome"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={columns.visible}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => row.payoutId}
          label="Payouts with an unknown outcome"
          error={!page && error ? "The worklist could not be loaded." : undefined}
          onRetry={() => router.refresh()}
          empty={{
            title: "Nothing to reconcile",
            body: "Every payout has a known outcome from its provider.",
          }}
          rowActions={(row) => (
            <RowActions
              label={row.merchantTransactionId ?? row.payoutId}
              actions={[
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
              page={page.page}
              pageSize={size as PageSize}
              totalItems={page.total}
              hint="Oldest first; sorting orders this page only"
              onPageChange={(to) => {
                const next = nextSize.current ?? size;
                nextSize.current = null;
                startTransition(() => router.replace(unknownHref(to, next)));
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

"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { useColumnChoice } from "@/components/data-table/column-choice";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { ExportButton } from "@/components/ui/export-button";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import type { ServiceRead } from "@/features/collections/service/api";
import { PAYOUT_STATUSES, PAYOUT_STATUS_LOOKS } from "@/features/payouts/service/model";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import {
  merchantPayoutsHref,
  type MerchantPayoutAccount,
  type MerchantPayoutPage,
  type MerchantPayoutQuery,
} from "../model";
import { exportMerchantPayoutsAction } from "../export-actions";
import { InitiatePayoutButton } from "./initiate-payout-dialog";
import { payoutColumns } from "./payout-table";

/**
 * The Payouts tab's full history (MER-02), laid out like Payouts' own admin list: the toolbar
 * (a transaction-ID search, status filter, Columns and Export, the "Initiate payout" action), the
 * table on a plain white card with sortable columns and a ⋮ menu per row, pagination underneath.
 * The service filters and pages, so the URL carries status, the search and page/size and every
 * view can be shared or bookmarked; sorting only orders the page already on screen.
 */
export function MerchantPayoutsView({
  query,
  page,
  accounts,
  canInitiate,
}: {
  query: MerchantPayoutQuery;
  page: ServiceRead<MerchantPayoutPage>;
  accounts: MerchantPayoutAccount[];
  canInitiate: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const columns = useColumnChoice("merchant-payouts", payoutColumns);
  const sorted = useClientSort(page.ok ? page.data.content : [], columns.visible);
  const [search, setSearch] = useState(query.merchantTransactionId);
  const filtered = Boolean(query.status || query.merchantTransactionId);

  const go = (change: Partial<MerchantPayoutQuery>) =>
    startTransition(() => router.replace(merchantPayoutsHref({ ...query, page: 1, ...change })));

  // The transaction-ID search applies once typing pauses; the service does the matching.
  const typing = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (search === query.merchantTransactionId) return;
    if (typing.current) clearTimeout(typing.current);
    typing.current = setTimeout(() => go({ merchantTransactionId: search.trim() }), 450);
    return () => {
      if (typing.current) clearTimeout(typing.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        search={{
          value: search,
          onChange: setSearch,
          label: "Find a payout by its transaction ID",
          placeholder: "Transaction ID",
        }}
        filters={
          <FilterSelect
            label="Status"
            value={query.status}
            onChange={(value) => go({ status: value })}
          >
            <option value="">Any status</option>
            {PAYOUT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLook(PAYOUT_STATUS_LOOKS, status).label}
              </option>
            ))}
          </FilterSelect>
        }
        actions={
          <>
            {columns.menu}
            <ExportButton exportAction={() => exportMerchantPayoutsAction(query)} iconOnly />
            {canInitiate && <InitiatePayoutButton accounts={accounts} />}
          </>
        }
      />

      {!page.ok && <ServiceErrorNotice error={page.error} />}

      <section
        aria-label="Payouts"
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
          label="Payouts"
          error={!page.ok ? "The payouts could not be loaded." : undefined}
          filtered={filtered}
          empty={{
            title: "No payouts",
            body: filtered ? undefined : "Initiate a payout to see it here.",
          }}
          onRowOpen={(row) => router.push(`/merchant/payouts/${row.payoutId}`)}
          rowOpenLabel={(row) => `Open payout ${row.merchantTransactionId ?? row.payoutId}`}
          rowActions={(row) => (
            <RowActions
              label={row.merchantTransactionId ?? row.payoutId}
              actions={[
                {
                  label: "Open payout",
                  icon: ExternalLink,
                  onSelect: () => router.push(`/merchant/payouts/${row.payoutId}`),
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
        {page.ok && (
          <div className="border-t border-psp-divider px-5 py-3">
            <Pagination
              page={query.page}
              pageSize={query.size as PageSize}
              totalItems={page.data.totalElements}
              onPageChange={(to) => go({ page: to })}
              onPageSizeChange={(to) => go({ page: 1, size: to })}
            />
          </div>
        )}
      </section>
    </div>
  );
}

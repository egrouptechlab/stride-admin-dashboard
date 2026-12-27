"use client";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Copy, ExternalLink } from "lucide-react";
import { DataTable } from "@/components/data-table/data-table";
import { FilterSelect, ListToolbar } from "@/components/data-table/list-toolbar";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import type { ServiceRead } from "@/features/collections/service/api";
import { STATUS_LOOKS } from "@/features/collections/service/model";
import { statusLook } from "@/lib/status";
import { cn } from "@/lib/utils";
import {
  merchantCollectionsHref,
  MERCHANT_RECEIPT_STATUSES,
  type MerchantReceiptPage,
  type MerchantReceiptQuery,
} from "../model";
import { receiptColumns } from "./receipt-table";

/**
 * The Collections tab's full history (MER-03), laid out like the rest of the module: the toolbar
 * (status filter), the table on a plain white card with sortable columns and a ⋮ menu per row,
 * pagination underneath. The service filters and pages, so the URL carries status, page and page
 * size and every view can be shared or bookmarked; sorting only orders the page already on screen.
 */
export function MerchantCollectionsView({
  query,
  page,
}: {
  query: MerchantReceiptQuery;
  page: ServiceRead<MerchantReceiptPage>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const sorted = useClientSort(page.ok ? page.data.records : [], receiptColumns);
  const filtered = Boolean(query.status);

  const go = (change: Partial<MerchantReceiptQuery>) =>
    startTransition(() =>
      router.replace(merchantCollectionsHref({ ...query, page: 1, ...change }))
    );

  return (
    <div className="flex flex-col gap-4">
      <ListToolbar
        filters={
          <FilterSelect
            label="Status"
            value={query.status}
            onChange={(value) => go({ status: value })}
          >
            <option value="">Any status</option>
            {MERCHANT_RECEIPT_STATUSES.map((status) => (
              <option key={status} value={status}>
                {statusLook(STATUS_LOOKS.receipts, status).label}
              </option>
            ))}
          </FilterSelect>
        }
      />

      {!page.ok && <ServiceErrorNotice error={page.error} />}

      <section
        aria-label="Collections"
        aria-busy={pending}
        className={cn(
          "overflow-hidden rounded-xl surface-paper transition-opacity",
          pending && "opacity-60"
        )}
      >
        <DataTable
          columns={receiptColumns}
          rows={sorted.rows}
          {...sorted.sorting}
          getRowId={(row) => row.publicId}
          label="Collections"
          error={!page.ok ? "The payments could not be loaded." : undefined}
          filtered={filtered}
          empty={{
            title: "No payments received yet",
          }}
          onRowOpen={(row) => router.push(`/merchant/collections/${row.publicId}`)}
          rowOpenLabel={(row) =>
            `Open payment ${row.merchantBillRef ?? row.referenceCode ?? row.publicId}`
          }
          rowActions={(row) => (
            <RowActions
              label={row.merchantBillRef ?? row.referenceCode ?? row.publicId}
              actions={[
                {
                  label: "Open payment",
                  icon: ExternalLink,
                  onSelect: () => router.push(`/merchant/collections/${row.publicId}`),
                },
                {
                  label: "Copy public ID",
                  icon: Copy,
                  onSelect: () => void navigator.clipboard?.writeText(row.publicId),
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
              totalItems={page.data.totalRecords}
              onPageChange={(to) => go({ page: to })}
              onPageSizeChange={(to) => go({ page: 1, size: to })}
            />
          </div>
        )}
      </section>
    </div>
  );
}

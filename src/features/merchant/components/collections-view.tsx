import Link from "next/link";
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
import { ReceiptsTable } from "./receipt-table";

function StatusFilter({ query }: { query: MerchantReceiptQuery }) {
  const chip = (status: string, label: string) => (
    <Link
      key={status || "all"}
      href={merchantCollectionsHref({ status, page: 1 })}
      className={cn(
        "rounded-full px-3 py-1 text-note font-medium",
        query.status === status
          ? "bg-psp-ink text-white"
          : "border border-psp-line text-psp-muted hover:text-psp-ink"
      )}
    >
      {label}
    </Link>
  );
  return (
    <div className="flex flex-wrap gap-2">
      {chip("", "All")}
      {MERCHANT_RECEIPT_STATUSES.map((status) =>
        chip(status, statusLook(STATUS_LOOKS.receipts, status).label)
      )}
    </div>
  );
}

function Pager({ query, page }: { query: MerchantReceiptQuery; page: MerchantReceiptPage }) {
  const hasPrev = page.pageNumber > 0;
  const hasNext = page.pageNumber + 1 < page.totalPages;
  return (
    <div className="flex items-center justify-between text-note text-psp-muted">
      <span>
        Page {page.totalPages === 0 ? 0 : page.pageNumber + 1} of {page.totalPages} ·{" "}
        {page.totalRecords} payment{page.totalRecords === 1 ? "" : "s"}
      </span>
      <div className="flex gap-2">
        <Link
          aria-disabled={!hasPrev}
          href={merchantCollectionsHref({ ...query, page: query.page - 1 })}
          className={cn(
            "rounded-md border border-psp-line px-3 py-1 font-medium",
            hasPrev ? "text-psp-ink" : "pointer-events-none text-psp-muted opacity-50"
          )}
        >
          Previous
        </Link>
        <Link
          aria-disabled={!hasNext}
          href={merchantCollectionsHref({ ...query, page: query.page + 1 })}
          className={cn(
            "rounded-md border border-psp-line px-3 py-1 font-medium",
            hasNext ? "text-psp-ink" : "pointer-events-none text-psp-muted opacity-50"
          )}
        >
          Next
        </Link>
      </div>
    </div>
  );
}

export function MerchantCollectionsView({
  query,
  page,
}: {
  query: MerchantReceiptQuery;
  page: ServiceRead<MerchantReceiptPage>;
}) {
  return (
    <div className="flex flex-col gap-4">
      <StatusFilter query={query} />
      {page.ok ? (
        <>
          <ReceiptsTable receipts={page.data.records} />
          <Pager query={query} page={page.data} />
        </>
      ) : (
        <ServiceErrorNotice error={page.error} />
      )}
    </div>
  );
}

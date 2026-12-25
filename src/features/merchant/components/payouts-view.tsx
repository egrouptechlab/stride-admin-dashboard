import Link from "next/link";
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
import { InitiatePayoutButton } from "./initiate-payout-dialog";
import { PayoutsTable } from "./payout-table";

function StatusFilter({ query }: { query: MerchantPayoutQuery }) {
  const chip = (status: string, label: string) => (
    <Link
      key={status || "all"}
      href={merchantPayoutsHref({ status, page: 1 })}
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
      {PAYOUT_STATUSES.map((status) => chip(status, statusLook(PAYOUT_STATUS_LOOKS, status).label))}
    </div>
  );
}

function Pager({ query, page }: { query: MerchantPayoutQuery; page: MerchantPayoutPage }) {
  const hasPrev = page.page > 0;
  const hasNext = page.page + 1 < page.totalPages;
  return (
    <div className="flex items-center justify-between text-note text-psp-muted">
      <span>
        Page {page.totalPages === 0 ? 0 : page.page + 1} of {page.totalPages} · {page.totalElements}{" "}
        payout{page.totalElements === 1 ? "" : "s"}
      </span>
      <div className="flex gap-2">
        <Link
          aria-disabled={!hasPrev}
          href={merchantPayoutsHref({ ...query, page: query.page - 1 })}
          className={cn(
            "rounded-md border border-psp-line px-3 py-1 font-medium",
            hasPrev ? "text-psp-ink" : "pointer-events-none text-psp-muted opacity-50"
          )}
        >
          Previous
        </Link>
        <Link
          aria-disabled={!hasNext}
          href={merchantPayoutsHref({ ...query, page: query.page + 1 })}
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
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <StatusFilter query={query} />
        {canInitiate && <InitiatePayoutButton accounts={accounts} />}
      </div>
      {page.ok ? (
        <>
          <PayoutsTable payouts={page.data.content} />
          <Pager query={query} page={page.data} />
        </>
      ) : (
        <ServiceErrorNotice error={page.error} />
      )}
    </div>
  );
}

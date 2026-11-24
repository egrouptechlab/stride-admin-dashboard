import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutsApi } from "@/features/payouts/api";
import { PayoutsRegister } from "@/features/payouts/components/payouts-register";
import {
  DESTINATION_TYPE_LABELS,
  ORIGIN_LABELS,
  PAYOUT_LOOKS,
  PURPOSE_LABELS,
  RAIL_LABELS,
  type PayoutListQuery,
} from "@/features/payouts/model";
import { dayParam, enumParam, idParam, textParam } from "@/lib/url-params";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

const keysOf = <T extends Record<string, string>>(labels: T) =>
  Object.keys(labels) as (keyof T & string)[];

export default async function PayoutsListPage({ searchParams }: PageProps<"/payouts/list">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  // Dashboard figures (PAY-11) open this list with their own filters.
  const params = await searchParams;
  const initialQuery: PayoutListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, Object.keys(PAYOUT_LOOKS)),
    merchantId: idParam(params.merchant),
    rail: enumParam(params.rail, keysOf(RAIL_LABELS)),
    destinationType: enumParam(params.destination, keysOf(DESTINATION_TYPE_LABELS)),
    originSystem: enumParam(params.origin, keysOf(ORIGIN_LABELS)),
    purpose: enumParam(params.purpose, keysOf(PURPOSE_LABELS)),
    providerId: idParam(params.provider),
    batchId: idParam(params.batch),
    currency: textParam(params.currency, 3)?.match(/^[A-Z]{3}$/)?.[0],
    failureCode: textParam(params.failure, 40)?.match(/^[A-Z0-9_]+$/)?.[0],
    fromDay: dayParam(params.from),
    toDay: dayParam(params.to),
  };
  const [page, options] = await Promise.all([
    payoutsApi.payouts(initialQuery).catch(() => null),
    payoutsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payouts" section="Payouts" />
      {page && options ? (
        <PayoutsRegister initial={page} initialQuery={initialQuery} options={options} />
      ) : (
        <AlertBanner tone="warning">
          Payouts could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

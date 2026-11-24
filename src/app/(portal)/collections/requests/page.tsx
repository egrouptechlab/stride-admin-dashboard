import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { RequestRegister } from "@/features/collections/components/registers";
import { dayParam, enumParam, idParam } from "@/lib/url-params";
import { REQUEST_LOOKS, type RequestListQuery } from "@/features/collections/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function PaymentRequestsPage({
  searchParams,
}: PageProps<"/collections/requests">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  // A dashboard figure opens this list with its own filters (COL-08).
  const params = await searchParams;
  const initialQuery: RequestListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, Object.keys(REQUEST_LOOKS)),
    paybillId: idParam(params.paybill),
    fromDay: dayParam(params.from),
    toDay: dayParam(params.to),
  };
  const [page, options] = await Promise.all([
    collectionsApi.requests(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payment requests" section="Collections" />
      {page && options ? (
        <RequestRegister initial={page} initialQuery={initialQuery} paybills={options.paybills} />
      ) : (
        <AlertBanner tone="warning">
          Payment requests could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

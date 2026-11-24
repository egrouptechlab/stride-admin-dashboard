import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { PaymentRegister } from "@/features/collections/components/registers";
import { dayParam, enumParam, idParam, textParam } from "@/lib/url-params";
import { PAYMENT_LOOKS, type PaymentListQuery } from "@/features/collections/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function ReceivedPaymentsPage({
  searchParams,
}: PageProps<"/collections/payments">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  // A dashboard figure opens this list with its own filters (COL-08).
  const params = await searchParams;
  const initialQuery: PaymentListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, Object.keys(PAYMENT_LOOKS)),
    paybillId: idParam(params.paybill),
    merchantId: idParam(params.merchant),
    currency: textParam(params.currency, 3)?.match(/^[A-Z]{3}$/)?.[0],
    posted: enumParam(params.posted, ["yes", "no"] as const),
    fromDay: dayParam(params.from),
    toDay: dayParam(params.to),
  };
  const [page, options] = await Promise.all([
    collectionsApi.payments(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Received payments" section="Collections" />
      {page && options ? (
        <PaymentRegister
          initial={page}
          initialQuery={initialQuery}
          paybills={options.paybills}
          merchantName={textParam(params.merchant_name, 80)}
        />
      ) : (
        <AlertBanner tone="warning">
          Received payments could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

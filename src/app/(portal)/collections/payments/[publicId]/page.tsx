import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { canProposeRefund } from "@/features/finance/refunds";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { ServiceRecord } from "@/features/collections/service/components/service-record";

const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * One received payment, any merchant's or in suspense, live from collection-service
 * (`GET /reports/received-payments/{publicId}`).
 */
export default async function ReceivedPaymentPage({
  params,
}: PageProps<"/collections/payments/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { publicId } = await params;
  if (!PUBLIC_ID.test(publicId)) notFound();
  const result = await (await lookupApi()).record("receipts", publicId);
  if (!result.ok && result.error.status === 404) notFound();
  const canRefund = result.ok
    ? canProposeRefund(
        result.data.row.row.status,
        hasPermission(session.grants, PERMISSIONS.refundPropose)
      )
    : false;
  return (
    <>
      <PageHeading title="Received payment" section="Collections / Received payments" />
      {result.ok ? (
        <ServiceRecord
          item={result.data.row}
          body={JSON.stringify(result.data.body, null, 2)}
          canRefund={canRefund}
        />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}

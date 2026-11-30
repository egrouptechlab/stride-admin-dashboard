import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { ServiceRecord } from "@/features/collections/service/components/service-record";

const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One payment request, live from collection-service (`GET /charge/{publicId}`). */
export default async function PaymentRequestPage({
  params,
}: PageProps<"/collections/requests/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { publicId } = await params;
  if (!PUBLIC_ID.test(publicId)) notFound();
  const result = await (await lookupApi()).record("requests", publicId);
  // Not found, or another organisation's: the service doesn't say which.
  if (!result.ok && result.error.status === 404) notFound();
  return (
    <>
      <PageHeading title="Payment request" section="Collections / Payment requests" />
      {result.ok ? (
        <ServiceRecord item={result.data.row} body={JSON.stringify(result.data.body, null, 2)} />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { getMerchantCollection } from "@/features/merchant/api";
import { MerchantReceiptDetail } from "@/features/merchant/components/receipt-detail";

const PUBLIC_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One of the caller's own received payments, live from collection-service (`GET /payments/c2b/{publicId}`). */
export default async function MerchantCollectionPage({
  params,
}: PageProps<"/merchant/collections/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantCollectionView)) notFound();
  const { publicId } = await params;
  if (!PUBLIC_ID.test(publicId)) notFound();
  const result = await getMerchantCollection(publicId);
  if (!result.ok && (result.error.status === 404 || result.error.status === 403)) notFound();
  return (
    <>
      <PageHeading title="Payment received" section="Merchant / Collections" />
      {result.ok ? (
        <MerchantReceiptDetail receipt={result.data} />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}

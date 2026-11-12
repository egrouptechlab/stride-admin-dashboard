import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { RequestDetailView } from "@/features/collections/components/request-detail";

export default async function PaymentRequestPage({
  params,
}: PageProps<"/collections/requests/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { publicId } = await params;
  // undefined: the read failed (shown as a warning); null: no such request (404).
  const request = await collectionsApi.request(publicId).catch(() => undefined);
  if (request === null) notFound();
  return (
    <>
      <PageHeading
        title={request?.merchantTransactionId ?? "Payment request"}
        section="Collections / Payment requests"
      />
      {request ? (
        <RequestDetailView
          request={request}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          This payment request could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

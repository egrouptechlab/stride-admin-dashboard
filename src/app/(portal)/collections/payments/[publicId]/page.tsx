import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { PaymentDetailView } from "@/features/collections/components/payment-detail";

export default async function ReceivedPaymentPage({
  params,
}: PageProps<"/collections/payments/[publicId]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { publicId } = await params;
  // undefined: the read failed (shown as a warning); null: no such payment (404).
  const payment = await collectionsApi.payment(publicId).catch(() => undefined);
  if (payment === null) notFound();
  return (
    <>
      <PageHeading
        title={payment?.receipt ?? "Received payment"}
        section="Collections / Received payments"
      />
      {payment ? (
        <PaymentDetailView
          payment={payment}
          canOpenMerchant={hasPermission(session.grants, PERMISSIONS.merchantView)}
        />
      ) : (
        <AlertBanner tone="warning">
          This payment could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

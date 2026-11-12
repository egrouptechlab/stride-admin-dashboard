import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { PaymentRegister, PaymentsNav } from "@/features/collections/components/registers";
import type { PaymentListQuery } from "@/features/collections/model";

export default async function ReceivedPaymentsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const initialQuery: PaymentListQuery = { page: 1, pageSize: 25 };
  const [page, options] = await Promise.all([
    collectionsApi.payments(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Received payments" section="Collections" />
      <div className="mb-4">
        <PaymentsNav current="payments" />
      </div>
      {page && options ? (
        <PaymentRegister initial={page} initialQuery={initialQuery} paybills={options.paybills} />
      ) : (
        <AlertBanner tone="warning">
          Received payments could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

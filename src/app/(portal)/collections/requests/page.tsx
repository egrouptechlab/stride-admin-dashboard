import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { PaymentsNav, RequestRegister } from "@/features/collections/components/registers";
import type { RequestListQuery } from "@/features/collections/model";

export default async function PaymentRequestsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const initialQuery: RequestListQuery = { page: 1, pageSize: 25 };
  const [page, options] = await Promise.all([
    collectionsApi.requests(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payment requests" section="Collections" />
      <div className="mb-4">
        <PaymentsNav current="requests" />
      </div>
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

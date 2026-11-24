import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { SuspenseQueue } from "@/features/collections/components/suspense-queue";
import { enumParam, idParam } from "@/lib/url-params";
import { SUSPENSE_STATUS_LOOKS, type SuspenseListQuery } from "@/features/collections/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function SuspenseQueuePage({
  searchParams,
}: PageProps<"/collections/suspense">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  // A dashboard figure opens the queue on a status, or on the cases past their SLA (COL-08).
  const params = await searchParams;
  const overdue = params.overdue === "1";
  const initialQuery: SuspenseListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    // Reconciliation opens the queue on one paybill (FIN-04).
    paybillId: idParam(params.paybill),
    ...(overdue
      ? { overdue: true }
      : { status: enumParam(params.status, Object.keys(SUSPENSE_STATUS_LOOKS)) ?? "OPEN" }),
  };
  const [page, options] = await Promise.all([
    collectionsApi.suspenseCases(initialQuery).catch(() => null),
    collectionsApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Suspense queue" section="Collections" />
      {page && options ? (
        <SuspenseQueue initial={page} initialQuery={initialQuery} paybills={options.paybills} />
      ) : (
        <AlertBanner tone="warning">
          The suspense queue could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

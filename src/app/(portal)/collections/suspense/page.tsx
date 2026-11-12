import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { collectionsApi } from "@/features/collections/api";
import { SuspenseQueue } from "@/features/collections/components/suspense-queue";
import type { SuspenseListQuery } from "@/features/collections/model";

export default async function SuspenseQueuePage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const initialQuery: SuspenseListQuery = { page: 1, pageSize: 25, status: "OPEN" };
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

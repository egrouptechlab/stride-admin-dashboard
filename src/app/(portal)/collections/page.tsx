import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { CollectionsOverview } from "@/features/collections/service/components/overview";
import { loadOverview } from "@/features/collections/service/overview";

/**
 * The Collections home: an overview of money received and payment requests, read live from
 * collection-service, for the last 7 days by default.
 */
export default async function CollectionsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const overview = await lookupApi()
    .then((api) => loadOverview(api, { preset: "7" }))
    .catch(() => null);
  return (
    <>
      <PageHeading title="Overview" section="Collections" />
      <CollectionsOverview
        initial={overview}
        initialError={overview ? null : "Could not load the overview. Refresh to try again."}
      />
    </>
  );
}

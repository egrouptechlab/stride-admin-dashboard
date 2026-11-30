import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { collectionServiceSettings } from "@/lib/api/collection-service-transport";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { LookupReports } from "@/features/collections/service/components/lookup-reports";
import { defaultLookupQuery } from "@/features/collections/service/model";
import { loadLookupReport } from "@/features/collections/service/report";

/**
 * Lookup reports: what collection-service's lookup endpoints return right now, read live from
 * the service through the portal's API client. Read-only.
 */
export default async function LookupReportsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { baseUrl, organisationId } = collectionServiceSettings();
  const query = defaultLookupQuery();
  const report = await lookupApi()
    .then((api) => loadLookupReport(api, query))
    .catch(() => null);
  return (
    <>
      <PageHeading title="Lookup reports" section="Collections" />
      <LookupReports
        initial={report}
        initialError={report ? null : "Could not build the report. Refresh to try again."}
        initialQuery={query}
        info={{ baseUrl, organisationId }}
      />
    </>
  );
}

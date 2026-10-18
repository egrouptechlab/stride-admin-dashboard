import { notFound } from "next/navigation";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PageHeading, type PageHeadingText } from "@/components/portal/page-heading";
import { hasModulePermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { donorsApi } from "@/features/donors/api";
import { DonorsContent } from "@/features/donors/components";

/**
 * The donor register. The API lists the donors behind the projects of every pillar the
 * caller can see; it has no per-pillar filter yet, so a pillar workspace shows the same list.
 */
export async function DonorsScreen({ heading }: { heading: PageHeadingText }) {
  const session = await requireSession();
  if (!hasModulePermission(session.grants, "DASHBOARD_VIEW")) notFound();
  const initial = await donorsApi.list({ page: 1, pageSize: 25 }).catch(() => null);
  if (!initial)
    return (
      <>
        <PageHeading {...heading} />
        <AlertBanner tone="warning">
          Donors could not be loaded. Refresh the page to try again.
        </AlertBanner>
      </>
    );
  return <DonorsContent heading={heading} initial={initial} grants={session.grants} />;
}

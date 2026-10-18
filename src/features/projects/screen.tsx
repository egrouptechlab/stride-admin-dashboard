import { notFound } from "next/navigation";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PageHeading, type PageHeadingText } from "@/components/portal/page-heading";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ProjectsContent } from "@/features/projects/components";
import { projectsApi } from "@/features/projects/api";

/** Funded projects, across pillars or, with `pillarId`, one pillar's only. */
export async function ProjectsScreen({
  heading,
  pillarId,
}: {
  heading: PageHeadingText;
  pillarId?: number;
}) {
  const session = await requireSession();
  if (
    pillarId === undefined
      ? !hasModulePermission(session.grants, "DASHBOARD_VIEW")
      : !hasPermission(session.grants, "DASHBOARD_VIEW", { pillarId })
  )
    notFound();
  const [initial, options] = await Promise.all([
    projectsApi.list({ page: 1, pageSize: 25, filters: { pillar_id: pillarId } }).catch(() => null),
    projectsApi.options().catch(() => null),
  ]);
  if (!initial)
    return (
      <>
        <PageHeading {...heading} />
        <AlertBanner tone="warning">
          Projects could not be loaded. Refresh the page to try again.
        </AlertBanner>
      </>
    );
  return (
    <ProjectsContent
      heading={heading}
      initial={initial}
      // A pillar workspace files new projects in its own pillar only.
      pillars={(options?.pillars ?? []).filter(
        (item) =>
          (pillarId === undefined || item.id === pillarId) &&
          hasPermission(session.grants, "DASHBOARD_VIEW", { pillarId: item.id })
      )}
      pillarId={pillarId}
      grants={session.grants}
    />
  );
}

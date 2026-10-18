import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import type { PageHeadingText } from "@/components/portal/page-heading";
import { grantsApi } from "@/features/grants/api";
import { GrantsContent } from "@/features/grants/components";

/**
 * The grant applications queue, across pillars or, with `pillarId`, one pillar's only.
 * A pillar workspace opens each application under its own path, so its menu stays.
 */
export async function GrantsScreen({
  heading,
  pillarId,
  detailPath,
}: {
  heading: PageHeadingText;
  pillarId?: number;
  detailPath?: string;
}) {
  const session = await requireSession();
  if (
    pillarId === undefined
      ? !hasModulePermission(session.grants, "GRANT_APPLICATION_VIEW")
      : !hasPermission(session.grants, "GRANT_APPLICATION_VIEW", { pillarId })
  )
    notFound();
  const [initial, pillars] = await Promise.all([
    grantsApi.list({ page: 1, pageSize: 25, pillarId }),
    grantsApi.pillars(),
  ]);
  return (
    <GrantsContent
      heading={heading}
      initial={initial}
      pillars={pillars}
      pillarId={pillarId}
      detailPath={detailPath}
      canExport={
        pillarId === undefined
          ? hasModulePermission(session.grants, "REPORT_EXPORT_CSV")
          : hasPermission(session.grants, "REPORT_EXPORT_CSV", { pillarId })
      }
    />
  );
}

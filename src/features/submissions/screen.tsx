import { notFound } from "next/navigation";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import type { PageHeadingText } from "@/components/portal/page-heading";
import { submissionsApi } from "@/features/submissions/api";
import { SubmissionsContent } from "@/features/submissions/components";

/** Pillar ids whose grants include a permission; module-wide grants cover every pillar. */
const pillarsWith = (
  grants: readonly { permissionCode: string; pillarId: number | null }[],
  code: string
) => {
  const own = grants.filter((grant) => grant.permissionCode === code);
  return own.some((grant) => grant.pillarId === null)
    ? [1, 2, 3, 4, 5, 6]
    : own.map((grant) => grant.pillarId).filter((id): id is number => id !== null);
};

/** Field submissions waiting for review, across pillars or, with `pillarId`, one pillar's. */
export async function SubmissionsScreen({
  heading,
  pillarId,
}: {
  heading: PageHeadingText;
  pillarId?: number;
}) {
  const session = await requireSession();
  if (
    pillarId === undefined
      ? !hasModulePermission(session.grants, "FIELD_SUBMISSION_VIEW")
      : !hasPermission(session.grants, "FIELD_SUBMISSION_VIEW", { pillarId })
  )
    notFound();
  const initial = await submissionsApi.list({ page: 1, pageSize: 12, pillarId });
  return (
    <SubmissionsContent
      heading={heading}
      initial={initial}
      pillarId={pillarId}
      reviewablePillarIds={pillarsWith(session.grants, "FIELD_SUBMISSION_REVIEW")}
      canExport={hasModulePermission(session.grants, "REPORT_EXPORT_CSV")}
      exportablePillarIds={pillarsWith(session.grants, "REPORT_EXPORT_CSV")}
    />
  );
}

import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { hasModulePermission, hasPermission } from "@/lib/auth/permissions";
import { grantsApi } from "@/features/grants/api";
import { GrantDetailContent } from "@/features/grants/components";
/**
 * One grant application's sign-off page, for the cross-pillar grants console or, with
 * `pillarId`, a pillar workspace (an application from another pillar is then not found).
 */
export async function GrantDetailScreen({
  id,
  pillarId,
  backHref = "/grants",
  section = "Records",
}: {
  id: string;
  pillarId?: number;
  backHref?: string;
  section?: string;
}) {
  const session = await requireSession();
  if (!hasModulePermission(session.grants, "GRANT_APPLICATION_VIEW")) notFound();
  if (!/^\d+$/.test(id)) notFound();
  const detail = await grantsApi.get(Number(id));
  if (
    !detail ||
    (pillarId !== undefined && detail.pillarId !== pillarId) ||
    !hasPermission(session.grants, "GRANT_APPLICATION_VIEW", { pillarId: detail.pillarId })
  )
    notFound();
  const code = detail.nextStatus
    ? {
        PREPARED: "GRANT_APPLICATION_PREPARE",
        REVIEWED: "GRANT_APPLICATION_REVIEW",
        APPROVED: "GRANT_APPLICATION_APPROVE",
      }[detail.nextStatus]
    : "";
  const distinctActor =
    detail.nextStatus === "REVIEWED"
      ? detail.signoffs.preparedBy !== session.user.id
      : detail.nextStatus === "APPROVED"
        ? ![detail.signoffs.preparedBy, detail.signoffs.reviewedBy].includes(session.user.id)
        : true;
  return (
    <GrantDetailContent
      heading={{
        title: "Grant application",
        section,
        description: `${detail.applicant} · ${detail.project}`,
      }}
      detail={detail}
      backHref={backHref}
      canAdvance={Boolean(
        code && distinctActor && hasPermission(session.grants, code, { pillarId: detail.pillarId })
      )}
      canSendBack={
        detail.previousStatus !== null &&
        hasPermission(
          session.grants,
          {
            PREPARED: "GRANT_APPLICATION_PREPARE",
            REVIEWED: "GRANT_APPLICATION_REVIEW",
            APPROVED: "GRANT_APPLICATION_APPROVE",
          }[detail.status as "PREPARED" | "REVIEWED" | "APPROVED"] ?? "",
          { pillarId: detail.pillarId }
        )
      }
      canEditAward={
        detail.award !== null &&
        hasPermission(session.grants, "GRANT_APPLICATION_APPROVE", { pillarId: detail.pillarId })
      }
      canDisburse={hasPermission(session.grants, "GRANT_DISBURSEMENT_RECORD", {
        pillarId: detail.pillarId,
      })}
      canDownload={hasPermission(session.grants, "DOCUMENT_DOWNLOAD", {
        pillarId: detail.pillarId,
      })}
      canLogReport={hasPermission(session.grants, "GRANT_REPORT_MANAGE", {
        pillarId: detail.pillarId,
      })}
    />
  );
}

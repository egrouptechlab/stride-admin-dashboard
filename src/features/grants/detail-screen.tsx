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
  if (!hasModulePermission(session.grants, "RECORD_READ")) notFound();
  if (!/^\d+$/.test(id)) notFound();
  const detail = await grantsApi.get(Number(id));
  if (
    !detail ||
    (pillarId !== undefined && detail.pillarId !== pillarId) ||
    !hasPermission(session.grants, "RECORD_READ", { pillarId: detail.pillarId })
  )
    notFound();
  const code = detail.nextStatus
    ? {
        PREPARED: "GRANT_PREPARE",
        REVIEWED: "GRANT_REVIEW",
        APPROVED: "GRANT_APPROVE",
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
            PREPARED: "GRANT_PREPARE",
            REVIEWED: "GRANT_REVIEW",
            APPROVED: "GRANT_APPROVE",
          }[detail.status as "PREPARED" | "REVIEWED" | "APPROVED"] ?? "",
          { pillarId: detail.pillarId }
        )
      }
      canEditAward={
        detail.award !== null &&
        hasPermission(session.grants, "GRANT_APPROVE", { pillarId: detail.pillarId })
      }
      canDisburse={hasPermission(session.grants, "RECORD_WRITE", {
        pillarId: detail.pillarId,
      })}
      canDownload={hasPermission(session.grants, "RECORD_READ", {
        pillarId: detail.pillarId,
      })}
      canLogReport={hasPermission(session.grants, "REPORT_WRITE", {
        pillarId: detail.pillarId,
      })}
    />
  );
}

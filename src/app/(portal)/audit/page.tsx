import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { auditApi } from "@/features/audit/api";
import { AuditRegister } from "@/features/audit/components/audit-register";
import { AUDIT_ACTIONS, type AuditListQuery } from "@/features/audit/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function AuditPage({ searchParams }: PageProps<"/audit">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.auditView)) notFound();
  const params = await searchParams;
  const userId = Number(params.user_account_id);
  const initialQuery: AuditListQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    ...(Number.isSafeInteger(userId) && userId > 0 ? { userId } : {}),
  };
  const [page, options] = await Promise.all([
    auditApi.list(initialQuery).catch(() => null),
    auditApi.options().catch(() => null),
  ]);
  return (
    <>
      <PageHeading
        title="Audit log"
        section="Administration"
        description="Every change made through the back office"
      />
      {page ? (
        <AuditRegister
          initial={page}
          initialQuery={initialQuery}
          actorName={initialQuery.userId === session.user.id ? session.user.name : null}
          actions={options?.actions ?? AUDIT_ACTIONS}
          canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        />
      ) : (
        <AlertBanner tone="warning">
          The audit log could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

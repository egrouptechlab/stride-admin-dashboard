import { notFound } from "next/navigation";
import { identityMode } from "@/lib/api/identity-routes";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { staffApi } from "@/features/staff/api";
import { StaffRegister } from "@/features/staff/components/staff-register";
import type { StaffListQuery } from "@/features/staff/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

export default async function StaffPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.staffManage)) notFound();
  const initialQuery: StaffListQuery = { page: 1, pageSize: DEFAULT_PAGE_SIZE };
  const page = await staffApi.list(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading
        title="Users"
        section="Administration"
        description="Who can use the back office, with which roles"
      />
      {page ? (
        <StaffRegister
          initial={page}
          initialQuery={initialQuery}
          selfId={session.user.id}
          canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
          identityMode={identityMode()}
          // Identity serves History from /audit-logs, which needs the audit permission.
          showHistory={!identityMode() || hasPermission(session.grants, PERMISSIONS.auditView)}
        />
      ) : (
        <AlertBanner tone="warning">
          Users could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

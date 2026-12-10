import { notFound } from "next/navigation";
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
  const [page, roles] = await Promise.all([
    staffApi.list(initialQuery).catch(() => null),
    staffApi.roles().catch(() => []),
  ]);
  return (
    <>
      <PageHeading
        title="Staff accounts"
        section="Administration"
        description="Who can use the back office, with which roles"
      />
      {page ? (
        <StaffRegister
          initial={page}
          initialQuery={initialQuery}
          roles={roles}
          selfId={session.user.id}
          canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        />
      ) : (
        <AlertBanner tone="warning">
          Staff accounts could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { staffApi } from "@/features/staff/api";
import { IdentityRoleCatalogue } from "@/features/roles/components/identity-role-catalogue";
import { RolePermissionEditor } from "@/features/roles/components/role-permission-editor";

export default async function RolesAndPermissionsPage() {
  const session = await requireSession();
  if (
    !hasAnyPermission(session.grants, [
      PERMISSIONS.roleManage,
      PERMISSIONS.staffManage,
      PERMISSIONS.auditView,
    ])
  )
    notFound();
  const canManage = hasPermission(session.grants, PERMISSIONS.roleManage);
  const catalogue = await staffApi.roles().catch(() => null);
  return (
    <>
      <PageHeading
        title="Roles & permissions"
        section="Administration"
        description="Access available to users and merchants"
      />
      {catalogue ? (
        canManage ? (
          <RolePermissionEditor roles={catalogue} />
        ) : (
          <IdentityRoleCatalogue roles={catalogue} />
        )
      ) : (
        <AlertBanner tone="warning">
          Roles could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { rolesApi } from "@/features/roles/api";
import { staffApi } from "@/features/staff/api";
import { identityMode } from "@/lib/api/identity-routes";
import { IdentityRoleCatalogue } from "@/features/roles/components/identity-role-catalogue";
import { RolesPage } from "@/features/roles/components/roles-page";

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
  if (identityMode()) {
    const catalogue = await staffApi.roles().catch(() => null);
    return (
      <>
        <PageHeading
          title="Roles & permissions"
          section="Administration"
          description="Access available to users and merchants"
        />
        {catalogue ? (
          <IdentityRoleCatalogue roles={catalogue} />
        ) : (
          <AlertBanner tone="warning">
            Roles could not be loaded. Refresh the page to try again.
          </AlertBanner>
        )}
      </>
    );
  }
  const [roles, permissions] = await Promise.all([
    rolesApi.roles().catch(() => null),
    rolesApi.permissions().catch(() => null),
  ]);
  // The roles the signed-in user holds: the page locks them (the BFF refuses SELF_ROLE anyway).
  const ownRoleNames = new Set(session.user.roles);
  return (
    <>
      <PageHeading title="Roles & permissions" section="Administration" />
      {roles && permissions ? (
        <RolesPage
          roles={roles}
          permissions={permissions}
          ownRoleIds={roles.filter((role) => ownRoleNames.has(role.name)).map((role) => role.id)}
          canManage={hasPermission(session.grants, PERMISSIONS.roleManage)}
        />
      ) : (
        <AlertBanner tone="warning">
          Roles could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

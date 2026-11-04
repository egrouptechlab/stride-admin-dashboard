import { notFound } from "next/navigation";
import { requireSession } from "@/lib/auth/session-server";
import { hasPermission } from "@/lib/auth/permissions";
import { adminApi } from "@/features/admin/api";
import { PermissionsContent } from "@/features/admin/permissions-components";

export default async function PermissionsPage() {
  const session = await requireSession();
  const canManageRoles = hasPermission(session.grants, "USER_WRITE"),
    canManagePermissions = hasPermission(session.grants, "USER_WRITE");
  if (!canManageRoles && !canManagePermissions) notFound();
  const [{ roles, permissions, grants }, ownRoles] = await Promise.all([
    adminApi.matrix(),
    adminApi.userRoles(session.user.id).catch(() => []),
  ]);
  // Only a System Super Administrator (assigned for all pillars) may change built-in roles.
  const superAdminRole = roles.find((role) => role.code === "SYSTEM_SUPER_ADMIN");
  const canEditBuiltInRoles = ownRoles.some(
    (link) =>
      link.role_id === superAdminRole?.id &&
      link.pillar_id === null &&
      link.status === "ACTIVE" &&
      !link.is_deleted
  );
  return (
    <PermissionsContent
      heading={{
        title: "Roles & permissions",
        section: "Admin",
        description: "Create roles and permissions, then choose exactly what each role can do",
      }}
      roles={roles}
      permissions={permissions}
      grants={grants}
      canManageRoles={canManageRoles}
      canManagePermissions={canManagePermissions}
      canEditBuiltInRoles={canManagePermissions && canEditBuiltInRoles}
    />
  );
}

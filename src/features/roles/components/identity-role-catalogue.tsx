"use client";
import { useMemo, useState } from "react";
import { Building2, KeyRound, Shield, UserCog } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { RegisterLayout } from "@/components/data-table/register-layout";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { PERMISSION_NAMES } from "@/lib/auth/catalog";
import type { RoleOption } from "@/features/staff/model";

const AUDIENCES = [
  { value: "", label: "All" },
  { value: "STAFF", label: "Back office" },
  { value: "MERCHANT", label: "Merchant" },
];

/** A permission code's readable name; codes the portal doesn't know show as they are. */
const permissionName = (code: string) => (PERMISSION_NAMES as Record<string, string>)[code] ?? code;

const columns: DataColumn<RoleOption>[] = [
  {
    id: "role",
    header: "Role",
    pinned: true,
    cell: (role) => (
      <span className="flex flex-col">
        <span className="font-semibold text-psp-ink">{role.name}</span>
        <span className="font-mono text-note text-psp-muted">{role.code}</span>
      </span>
    ),
  },
  {
    id: "audience",
    header: "For",
    cell: (role) => (
      <StatusBadge tone={role.audience === "STAFF" ? "info" : "neutral"}>
        {role.audience === "STAFF" ? "Back office users" : "Merchant users"}
      </StatusBadge>
    ),
  },
  {
    id: "description",
    header: "What it's for",
    cell: (role) => role.description ?? <span className="text-psp-faint">No description</span>,
  },
  {
    id: "permissions",
    header: "Permissions",
    className: "text-right tabular-nums",
    cell: (role) => role.permissions.length,
  },
];

/** A role's permissions by name, with the code underneath for anyone matching it to a grant. */
function PermissionList({ role }: { role: RoleOption }) {
  if (role.permissions.length === 0)
    return <p className="px-5 py-3 text-note text-psp-muted">This role grants no permissions.</p>;
  return (
    <ul
      aria-label={`${role.name} permissions`}
      className="grid gap-x-6 gap-y-2 px-5 py-3 sm:grid-cols-2 lg:grid-cols-3"
    >
      {[...role.permissions]
        .sort((a, b) => permissionName(a).localeCompare(permissionName(b)))
        .map((code) => (
          <li key={code} className="flex flex-col">
            <span className="text-body text-psp-ink">{permissionName(code)}</span>
            <span className="font-mono text-note text-psp-muted">{code}</span>
          </li>
        ))}
    </ul>
  );
}

/**
 * identity-service's role catalogue (`GET /roles`), read-only: identity defines the roles and
 * their permissions, and administrators assign them on a staff account or merchant user.
 */
export function IdentityRoleCatalogue({ roles }: { roles: RoleOption[] }) {
  const [audience, setAudience] = useState("");
  const [search, setSearch] = useState("");
  const permissionCount = useMemo(
    () => new Set(roles.flatMap((role) => role.permissions)).size,
    [roles]
  );
  const term = search.trim().toLowerCase();
  const shown = roles.filter(
    (role) =>
      (!audience || role.audience === audience) &&
      (!term ||
        role.name.toLowerCase().includes(term) ||
        role.code.toLowerCase().includes(term) ||
        role.permissions.some(
          (code) => code.includes(term) || permissionName(code).toLowerCase().includes(term)
        ))
  );
  return (
    <RegisterLayout
      stats={[
        { icon: Shield, value: roles.length, label: "Roles" },
        {
          icon: UserCog,
          value: roles.filter((role) => role.audience === "STAFF").length,
          label: "Back office roles",
          active: audience === "STAFF",
        },
        {
          icon: Building2,
          value: roles.filter((role) => role.audience !== "STAFF").length,
          label: "Merchant roles",
          active: audience === "MERCHANT",
        },
        { icon: KeyRound, value: permissionCount, label: "Permissions in use" },
      ]}
      banner={
        <p className="text-note text-psp-muted">
          Roles and their permissions are defined in identity-service. Assign them from a user under
          Users, or from a merchant&apos;s Users tab.
        </p>
      }
      tabs={
        <SegmentedFilter
          label="Who the role is for"
          value={audience}
          onChange={setAudience}
          options={AUDIENCES}
        />
      }
      toolbar={{
        search: {
          value: search,
          onChange: setSearch,
          label: "Search roles",
          placeholder: "Role name, code or permission",
        },
      }}
      table={
        <DataTable
          label="Roles"
          columns={columns}
          rows={shown}
          getRowId={(role) => role.code}
          filtered={Boolean(audience || term)}
          framed={false}
          openButton={false}
          renderExpanded={(role) => <PermissionList role={role} />}
        />
      }
    />
  );
}

"use client";
import { useState } from "react";
import { Boxes, KeyRound, Plus, ShieldCheck, ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { ListStats } from "@/components/data-table/list-stats";
import { ListToolbar, toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { Pagination } from "@/components/data-table/pagination";
import { useClientPaging } from "@/components/data-table/use-client-paging";
import { useClientSort } from "@/components/data-table/use-client-sort";
import type { PermissionView, RoleView } from "../api";

/** Role chips shown in a row before the rest fold into "+N more". */
const SHOWN_ROLES = 3;

const moduleLabel = (module: string) => module.replaceAll("_", " ");

/** Searchable, paginated list of every permission and the roles that hold it. */
export function CatalogueTab({
  roles,
  permissions,
  hasGrant,
  canManagePermissions,
  onNewPermission,
}: {
  roles: RoleView[];
  permissions: PermissionView[];
  hasGrant: (role: RoleView, permission: PermissionView) => boolean;
  canManagePermissions: boolean;
  onNewPermission: () => void;
}) {
  const [query, setQuery] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [roleFilter, setRoleFilter] = useState("");

  const modules = [...new Set(permissions.map((permission) => permission.module))].sort();
  const rolesWith = (permission: PermissionView) =>
    roles.filter((role) => hasGrant(role, permission));
  const filterRole = roles.find((role) => String(role.id) === roleFilter);
  const filtered = permissions.filter(
    (permission) =>
      (!moduleFilter || permission.module === moduleFilter) &&
      (!filterRole || hasGrant(filterRole, permission)) &&
      `${permission.name} ${permission.code} ${permission.description ?? ""}`
        .toLowerCase()
        .includes(query.toLowerCase())
  );
  const unheld = permissions.filter((permission) => rolesWith(permission).length === 0).length;

  const columns: DataColumn<PermissionView>[] = [
    {
      id: "permission",
      header: "Permission",
      sortValue: (row) => row.name,
      cell: (permission) => (
        <>
          <span className="block whitespace-nowrap font-semibold text-creaw-ink">
            {permission.name}
          </span>
          <span className="block font-mono text-[11.5px] text-creaw-faint">{permission.code}</span>
        </>
      ),
    },
    {
      id: "module",
      header: "Module",
      sortValue: (row) => row.module,
      cell: (permission) => (
        <span className="inline-block whitespace-nowrap rounded-md border border-creaw-line bg-creaw-surface px-2 py-0.5 text-[11.5px] font-semibold tracking-[.04em] text-creaw-ink-soft">
          {moduleLabel(permission.module)}
        </span>
      ),
    },
    {
      id: "description",
      header: "Description",
      sortValue: (row) => row.description,
      className: "min-w-[260px] max-w-[380px]",
      cell: (permission) => (
        <span className="text-[13.5px] leading-snug text-creaw-body">
          {permission.description ?? "—"}
        </span>
      ),
    },
    {
      id: "roles",
      header: "Roles",
      sortValue: (row) =>
        rolesWith(row)
          .map((role) => role.name)
          .join(", "),
      cell: (permission) => <RoleChips roles={rolesWith(permission)} />,
    },
  ];
  const { rows: sorted, sorting } = useClientSort(filtered, columns);
  const { pageRows: visible, pager, resetPage } = useClientPaging(sorted, 25);
  const filtering = Boolean(query || moduleFilter || roleFilter);

  return (
    <div className="space-y-5">
      <ListStats
        items={[
          { icon: KeyRound, label: "Permissions", value: permissions.length },
          { icon: Boxes, label: "Modules", value: modules.length },
          { icon: ShieldCheck, label: "Roles", value: roles.length },
          { icon: ShieldOff, label: "Not held by any role", value: unheld },
        ]}
      />
      <ListToolbar
        search={{
          value: query,
          label: "Search permission catalogue",
          placeholder: "Search by name, code or description",
          onChange: (value) => {
            setQuery(value);
            resetPage();
          },
        }}
        filters={
          <>
            <label>
              <span className="sr-only">Module</span>
              <select
                value={moduleFilter}
                onChange={(event) => {
                  setModuleFilter(event.target.value);
                  resetPage();
                }}
                className={toolbarSelectClass}
              >
                <option value="">All modules</option>
                {modules.map((module) => (
                  <option key={module} value={module}>
                    {moduleLabel(module)}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span className="sr-only">Held by role</span>
              <select
                value={roleFilter}
                onChange={(event) => {
                  setRoleFilter(event.target.value);
                  resetPage();
                }}
                className={toolbarSelectClass}
              >
                <option value="">All roles</option>
                {roles.map((role) => (
                  <option key={role.id} value={role.id}>
                    {role.name}
                  </option>
                ))}
              </select>
            </label>
          </>
        }
        actions={
          <Button
            size="lg"
            className="h-11 px-4"
            disabled={!canManagePermissions}
            onClick={onNewPermission}
          >
            <Plus />
            New permission
          </Button>
        }
      />
      <section className="overflow-hidden rounded-2xl border border-creaw-line bg-white">
        <DataTable
          framed={false}
          look="modern"
          label="Permissions"
          columns={columns}
          rows={visible}
          getRowId={(permission) => permission.id}
          filtered={filtering}
          sort={sorting.sort}
          onSortChange={(sort) => {
            sorting.onSortChange(sort);
            resetPage();
          }}
        />
        <div className="border-t border-creaw-divider px-5">
          <Pagination layout="centered" {...pager} />
        </div>
      </section>
    </div>
  );
}

/** The first few roles as chips, the rest folded into a "+N more" chip that names them on hover. */
function RoleChips({ roles }: { roles: RoleView[] }) {
  if (!roles.length) return <span className="text-[13px] text-creaw-faint">No roles</span>;
  const rest = roles.slice(SHOWN_ROLES);
  return (
    <span className="flex gap-1">
      {roles.slice(0, SHOWN_ROLES).map((role) => (
        <span
          key={role.id}
          className="whitespace-nowrap rounded-md bg-creaw-orange-soft px-2 py-0.5 text-[12px] font-medium text-[#8A3F20]"
        >
          {role.name}
        </span>
      ))}
      {rest.length > 0 && (
        <span
          title={rest.map((role) => role.name).join(", ")}
          className="whitespace-nowrap rounded-md border border-creaw-line px-2 py-0.5 text-[12px] font-medium text-creaw-body"
        >
          +{rest.length} more
          <span className="sr-only">: {rest.map((role) => role.name).join(", ")}</span>
        </span>
      )}
    </span>
  );
}

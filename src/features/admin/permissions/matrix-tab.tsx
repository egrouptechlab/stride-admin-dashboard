"use client";
import { Fragment, useState } from "react";
import { Check, LockKeyhole, Search } from "lucide-react";
import { filterSelectClass } from "@/components/ui/form-styles";
import type { PermissionView, RoleView } from "../api";

/** Full role × permission grid; each cell stages a grant or revocation. */
export function MatrixTab({
  roles,
  permissions,
  hasGrant,
  isUnsaved,
  onToggle,
  canManagePermissions,
  isLocked,
}: {
  roles: RoleView[];
  permissions: PermissionView[];
  hasGrant: (role: RoleView, permission: PermissionView) => boolean;
  isUnsaved: (role: RoleView, permission: PermissionView) => boolean;
  onToggle: (role: RoleView, permission: PermissionView) => void;
  canManagePermissions: boolean;
  /** Roles whose permissions this user can't change. */
  isLocked: (role: RoleView) => boolean;
}) {
  const [query, setQuery] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const allModules = [...new Set(permissions.map((permission) => permission.module))].sort();
  const shown = permissions.filter(
    (permission) =>
      (!moduleFilter || permission.module === moduleFilter) &&
      `${permission.name} ${permission.code}`.toLowerCase().includes(query.toLowerCase())
  );
  const modules = allModules.filter((module) =>
    shown.some((permission) => permission.module === module)
  );

  return (
    <section className="rounded-2xl border border-creaw-line bg-white">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-creaw-divider px-5 py-4">
        <div>
          <h2 className="font-heading text-xl font-bold">Role × permission matrix</h2>
          <p className="text-sm text-creaw-faint">
            Click any cell to grant or revoke. Changes are staged until you save.
          </p>
        </div>
        <ul aria-label="Legend" className="flex flex-wrap gap-4 text-xs text-creaw-body">
          <li className="flex items-center gap-1.5">
            <span className="flex size-5 items-center justify-center rounded-md bg-[#E3F3EA] text-[#1F7A4D]">
              <Check size={13} strokeWidth={3} aria-hidden="true" />
            </span>
            Granted
          </li>
          <li className="flex items-center gap-1.5">
            <span className="flex size-5 items-center justify-center rounded-md border border-creaw-line">
              <span className="size-1 rounded-full bg-[#CFC6BC]" />
            </span>
            Not granted
          </li>
          <li className="flex items-center gap-1.5">
            <span className="size-5 rounded-md bg-white ring-2 ring-[#E0822F] ring-inset" />
            Unsaved
          </li>
          <li className="flex items-center gap-1.5">
            <LockKeyhole size={14} aria-hidden="true" className="text-creaw-faint" />
            Built-in role
          </li>
        </ul>
      </div>
      <div className="flex flex-wrap items-center gap-3 px-5 py-3.5">
        <label className="flex h-10 min-w-52 max-w-[360px] flex-1 items-center gap-2 rounded-[10px] border border-creaw-line bg-creaw-canvas px-3">
          <Search size={18} aria-hidden className="shrink-0 text-creaw-faint" />
          <span className="sr-only">Search matrix permissions</span>
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search permissions"
            className="w-full min-w-0 bg-transparent text-sm outline-none"
          />
        </label>
        <label className="flex items-center gap-2 text-[13px] font-semibold text-creaw-body">
          Module
          <select
            value={moduleFilter}
            onChange={(event) => setModuleFilter(event.target.value)}
            className={filterSelectClass}
          >
            <option value="">All modules</option>
            {allModules.map((module) => (
              <option key={module} value={module}>
                {module.replaceAll("_", " ")}
              </option>
            ))}
          </select>
        </label>
        <span className="ml-auto text-[13px] text-creaw-faint">
          {shown.length} permissions × {roles.length} roles
        </span>
      </div>
      {/* Scrolls in both directions inside the card, so the role names and permission names stay in view. */}
      <div className="max-h-[calc(100vh-330px)] min-h-80 overflow-auto border-t border-creaw-divider">
        <table className="min-w-full border-separate border-spacing-0 text-sm">
          <thead>
            <tr>
              <th className="sticky left-0 top-0 z-30 min-w-64 border-b border-r border-creaw-line bg-creaw-surface px-4 py-3 text-left text-xs font-semibold uppercase tracking-[.06em] text-creaw-faint">
                Permission
              </th>
              {roles.map((role) => (
                <th
                  key={role.id}
                  scope="col"
                  className="sticky top-0 z-20 min-w-[92px] max-w-[110px] border-b border-creaw-line bg-creaw-surface px-2 py-3 align-bottom text-[11.5px] font-semibold leading-tight text-creaw-ink-soft"
                >
                  <span className="flex flex-col items-center gap-1">
                    {role.is_system_role && (
                      <LockKeyhole size={12} aria-label="Built-in" className="text-creaw-faint" />
                    )}
                    {role.name}
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {modules.map((module) => {
              const rows = shown.filter((permission) => permission.module === module);
              return (
                <Fragment key={module}>
                  <tr>
                    <th
                      scope="colgroup"
                      className="sticky left-0 z-10 border-b border-r border-creaw-line bg-[#FBF7F3] px-4 py-2 text-left text-[11.5px] font-semibold uppercase tracking-[.1em] text-primary"
                    >
                      {module.replaceAll("_", " ")}
                      <span className="ml-2 font-medium normal-case tracking-normal text-creaw-faint">
                        {rows.length}
                      </span>
                    </th>
                    <td
                      colSpan={roles.length}
                      className="border-b border-creaw-line bg-[#FBF7F3]"
                    />
                  </tr>
                  {rows.map((permission) => (
                    <tr key={permission.id} className="group/row">
                      <th
                        scope="row"
                        className="sticky left-0 z-10 border-b border-r border-creaw-divider bg-white px-4 py-2 text-left font-medium group-hover/row:bg-creaw-surface"
                      >
                        <span className="block text-[13.5px] leading-snug text-creaw-ink">
                          {permission.name}
                        </span>
                        <span className="block font-mono text-[11px] font-normal text-creaw-faint">
                          {permission.code}
                        </span>
                      </th>
                      {roles.map((role) => {
                        const granted = hasGrant(role, permission);
                        const unsaved = isUnsaved(role, permission);
                        return (
                          <td
                            key={role.id}
                            className="border-b border-creaw-divider px-2 py-2 text-center group-hover/row:bg-creaw-surface"
                          >
                            <button
                              type="button"
                              aria-label={`${role.name}: ${permission.name}`}
                              aria-pressed={granted}
                              disabled={!canManagePermissions || isLocked(role)}
                              onClick={() => onToggle(role, permission)}
                              className={`mx-auto flex size-7 items-center justify-center rounded-md transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary disabled:cursor-not-allowed ${granted ? "bg-[#E3F3EA] text-[#1F7A4D] enabled:hover:bg-[#CDEBD9]" : "border border-transparent enabled:hover:border-creaw-line-strong enabled:hover:bg-white"} ${unsaved ? "ring-2 ring-[#E0822F] ring-inset" : ""} ${isLocked(role) ? "opacity-70" : ""}`}
                            >
                              {granted ? (
                                <Check size={15} strokeWidth={3} aria-hidden="true" />
                              ) : (
                                <span
                                  aria-hidden="true"
                                  className="size-1 rounded-full bg-[#CFC6BC]"
                                />
                              )}
                            </button>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </Fragment>
              );
            })}
          </tbody>
        </table>
        {shown.length === 0 && (
          <p className="p-8 text-center text-sm text-creaw-faint">No permissions match.</p>
        )}
      </div>
    </section>
  );
}

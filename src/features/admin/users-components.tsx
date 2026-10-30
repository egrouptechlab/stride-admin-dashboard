"use client";
import { FormBanner } from "@/components/ui/form-banner";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  BadgeCheck,
  KeyRound,
  Pencil,
  Shield,
  ShieldPlus,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/data-table/data-table";
import { Pagination, type PageSize } from "@/components/data-table/pagination";
import { RowActions } from "@/components/data-table/row-actions";
import { ListStats } from "@/components/data-table/list-stats";
import { ListToolbar, toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { usePagedList } from "@/components/data-table/use-paged-list";
import { PageHeading, type PageHeadingText } from "@/components/portal/page-heading";
import { listUsersAction, userGrantsAction } from "./actions";
import type { SortState } from "@/components/data-table/sorting";
import type { AdminPage, RoleView, UserRoleView, UserView } from "./api";
import { staffColumns, statusLabel } from "./users/columns";
import { staffLookups } from "./users/sort-values";
import { AccountStatusDialog, RoleGrantsDialog, StaffDialog } from "./users/user-dialogs";

type Pillar = { id: number; name: string };
type UserQuery = {
  page: number;
  pageSize: number;
  search?: string;
  status?: string;
  sort?: SortState;
};
type Modal = { kind: "add" } | { kind: "edit" | "roles" | "status"; user: UserView } | null;

const statuses = ["ACTIVE", "INACTIVE", "DISABLED"];

/**
 * Staff accounts and their role grants. A user's navigation and data scope
 * are the union of every active role they hold, each global or per pillar.
 */
export function UsersContent({
  heading,
  initial,
  roles,
  pillars,
  permissionCount,
  multiRoleUsers = 0,
  canManageUsers,
  canManageRoles,
  currentUserId = 0,
}: {
  heading?: PageHeadingText;
  initial: AdminPage<UserView>;
  roles: RoleView[];
  pillars: Pillar[];
  /** How many staff hold more than one active role, counted by the API. */
  multiRoleUsers?: number;
  /** Size of the permission catalogue, when the user may see it. */
  permissionCount?: number;
  canManageUsers: boolean;
  canManageRoles: boolean;
  currentUserId?: number;
}) {
  const router = useRouter();
  const list = usePagedList<UserView, UserQuery>(
    initial,
    { page: 1, pageSize: 25 },
    listUsersAction
  );
  const [modal, setModal] = useState<Modal>(null);
  const [selected, setSelected] = useState<Set<string | number>>(new Set());
  const [feedback, setFeedback] = useState("");

  // Each user arrives with their role grants, so only the shown page's are held here.
  const assignments: UserRoleView[] = list.data.items.flatMap((user) => user.roles);
  const lookups = staffLookups(assignments, roles, pillars);
  const { grantsOf, roleName, scopeOf } = lookups;

  const close = () => setModal(null);
  const done = (message: string) => {
    setModal(null);
    setFeedback(message);
    void list.refresh();
    router.refresh();
  };
  const userFor = (kind: "roles" | "status") => (modal?.kind === kind ? modal.user : null);

  // The list may carry only derived role names; the grants dialog then loads the user's grants.
  const rolesUser = userFor("roles");
  const [loadedGrants, setLoadedGrants] = useState<{ userId: number; rows: UserRoleView[] }>();
  const needsGrants = Boolean(rolesUser && !grantsOf(rolesUser.id).length && rolesUser.role_names);
  useEffect(() => {
    if (!rolesUser || !needsGrants) return;
    let current = true;
    void userGrantsAction(rolesUser.id).then((result) => {
      if (current && result.data) setLoadedGrants({ userId: rolesUser.id, rows: result.data });
    });
    return () => {
      current = false;
    };
  }, [rolesUser, needsGrants]);
  const dialogGrants = !rolesUser
    ? []
    : needsGrants
      ? loadedGrants?.userId === rolesUser.id
        ? loadedGrants.rows
        : []
      : grantsOf(rolesUser.id);

  const addButton = (
    <Button
      size="lg"
      className="h-11 px-4"
      disabled={!canManageUsers}
      title={!canManageUsers ? "User management permission required" : undefined}
      onClick={() => setModal({ kind: "add" })}
    >
      <UserPlus />
      Add user
    </Button>
  );
  const stats = [
    { icon: Users, value: list.data.totalItems, label: "Staff accounts" },
    { icon: Shield, value: roles.length, label: "Roles configured" },
    { icon: BadgeCheck, value: multiRoleUsers, label: "Multi-role users" },
    { icon: KeyRound, value: permissionCount ?? "—", label: "Permissions" },
  ];

  return (
    <div className="space-y-5">
      {heading && <PageHeading {...heading} />}
      <ListStats items={stats} />
      <FormBanner tone="success">{feedback}</FormBanner>
      {!modal && <FormBanner tone="error">{list.error}</FormBanner>}
      <ListToolbar
        search={{
          value: list.query.search ?? "",
          label: "Search staff",
          placeholder: "Search by name, username or email",
          onChange: (value) => list.filter({ search: value || undefined }),
        }}
        actions={addButton}
        filters={
          <label>
            <span className="sr-only">Staff status</span>
            <select
              value={list.query.status ?? ""}
              onChange={(event) => list.filter({ status: event.target.value || undefined })}
              className={toolbarSelectClass}
            >
              <option value="">All statuses</option>
              {statuses.map((status) => (
                <option key={status} value={status}>
                  {statusLabel(status)}
                </option>
              ))}
            </select>
          </label>
        }
      />
      <section className="overflow-hidden rounded-2xl border border-creaw-line bg-white">
        {selected.size > 0 && (
          <div
            role="status"
            className="flex items-center gap-3 border-b border-[#F0CDBB] bg-creaw-orange-soft px-5 py-2.5 text-[13.5px]"
          >
            <span className="font-semibold text-primary">{selected.size} selected</span>
            <button
              type="button"
              onClick={() => setSelected(new Set())}
              className="font-semibold text-creaw-body underline-offset-2 hover:underline"
            >
              Clear selection
            </button>
          </div>
        )}
        <DataTable
          framed={false}
          look="modern"
          label="Staff"
          columns={staffColumns(
            lookups,
            canManageUsers ? (user) => setModal({ kind: "edit", user }) : undefined
          )}
          sort={list.query.sort}
          onSortChange={(sort) => list.filter({ sort })}
          rows={list.data.items}
          getRowId={(user) => user.id}
          selectedIds={selected}
          onSelectionChange={setSelected}
          rowLabel={(user) => `${user.first_name} ${user.last_name}`}
          loading={list.loading}
          filtered={Boolean(list.query.search || list.query.status)}
          rowActions={(user) => (
            <RowActions
              label={`${user.first_name} ${user.last_name}`}
              actions={[
                {
                  label: "Edit user",
                  icon: Pencil,
                  disabled: !canManageUsers,
                  onSelect: () => setModal({ kind: "edit", user }),
                },
                {
                  label: "Grant role",
                  icon: ShieldPlus,
                  disabled: !canManageRoles,
                  onSelect: () => setModal({ kind: "roles", user }),
                },
                {
                  label: user.status === "ACTIVE" ? "Deactivate" : "Reactivate",
                  icon: user.status === "ACTIVE" ? UserX : UserCheck,
                  destructive: user.status === "ACTIVE",
                  // Users cannot lock themselves out.
                  disabled: !canManageUsers || user.id === currentUserId,
                  onSelect: () => setModal({ kind: "status", user }),
                },
              ]}
            />
          )}
        />
        <div className="border-t border-creaw-divider px-5">
          <Pagination
            layout="centered"
            page={list.data.page}
            pageSize={list.data.pageSize as PageSize}
            totalItems={list.data.totalItems}
            hint="Multi-role users see the union of their roles’ modules"
            onPageChange={(page) => list.filter({ page }, false)}
            onPageSizeChange={(pageSize) => list.filter({ pageSize })}
          />
        </div>
      </section>
      <StaffDialog
        open={modal?.kind === "add" || modal?.kind === "edit"}
        user={modal?.kind === "edit" ? modal.user : null}
        onClose={close}
        onDone={done}
      />
      <RoleGrantsDialog
        user={userFor("roles")}
        grants={dialogGrants}
        roles={roles}
        pillars={pillars}
        roleName={roleName}
        scopeOf={scopeOf}
        isSelf={userFor("roles")?.id === currentUserId}
        onClose={close}
        onDone={done}
      />
      <AccountStatusDialog user={userFor("status")} onClose={close} onDone={done} />
    </div>
  );
}

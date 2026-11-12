"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, Lock, Pencil, Plus, Shield, ShieldCheck, Trash2, Users } from "lucide-react";
import { DataTable, type DataColumn } from "@/components/data-table/data-table";
import { ListStats } from "@/components/data-table/list-stats";
import { ListToolbar, toolbarSelectClass } from "@/components/data-table/list-toolbar";
import { RowActions } from "@/components/data-table/row-actions";
import { withSortValues } from "@/components/data-table/sorting";
import { useClientSort } from "@/components/data-table/use-client-sort";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { FormBanner } from "@/components/ui/form-banner";
import { fieldClass } from "@/components/ui/form-styles";
import { SegmentedFilter } from "@/components/ui/segmented-filter";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";
import { cn } from "@/lib/utils";
import { createRoleAction, deleteRoleAction, saveMatrixAction, updateRoleAction } from "../actions";
import type { PermissionView, RoleView } from "../model";
import { AREAS, cellKey, lockReason, matrixChanges, withEdits, type Audience } from "../rules";

type Tab = "roles" | "permissions" | "matrix";
type Modal =
  { kind: "create" } | { kind: "edit"; role: RoleView } | { kind: "delete"; role: RoleView } | null;

const AUDIENCE_LABEL: Record<Audience, string> = { STAFF: "Staff", MERCHANT: "Merchant users" };

/**
 * Roles & permissions (contract → Roles), after CREAW's page: the roles, the permission catalogue,
 * and the role × permission matrix with review before save. Nobody changes a role they hold.
 */
export function RolesPage({
  roles,
  permissions,
  ownRoleIds,
  canManage,
}: {
  roles: RoleView[];
  permissions: PermissionView[];
  ownRoleIds: number[];
  canManage: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<Tab>("roles");
  const [notice, setNotice] = useState("");
  const [modal, setModal] = useState<Modal>(null);
  const [matrixAudience, setMatrixAudience] = useState<Audience>("STAFF");
  const own = useMemo(() => new Set(ownRoleIds), [ownRoleIds]);
  const done = (message: string) => {
    setModal(null);
    setNotice(message);
    router.refresh();
  };

  return (
    <div className="flex flex-col gap-5">
      <ListStats
        items={[
          { icon: Shield, value: roles.length, label: "Roles" },
          {
            icon: ShieldCheck,
            value: roles.filter((role) => role.isSystem).length,
            label: "Built-in roles",
          },
          {
            icon: Users,
            value: roles.reduce((sum, role) => sum + role.memberCount, 0),
            label: "Role assignments",
          },
          { icon: KeyRound, value: permissions.length, label: "Permissions" },
        ]}
      />
      <FormBanner tone="success">{notice}</FormBanner>
      <SegmentedFilter
        label="Roles and permissions"
        value={tab}
        onChange={(value) => setTab(value as Tab)}
        options={[
          { value: "roles", label: "Roles", count: roles.length },
          { value: "permissions", label: "Permissions", count: permissions.length },
          { value: "matrix", label: "Matrix" },
        ]}
      />
      {tab === "roles" && (
        <RolesTab
          roles={roles}
          own={own}
          canManage={canManage}
          onCreate={() => setModal({ kind: "create" })}
          onEdit={(role) => setModal({ kind: "edit", role })}
          onPermissions={(role) => {
            setMatrixAudience(role.audience);
            setTab("matrix");
          }}
          onDelete={(role) => setModal({ kind: "delete", role })}
        />
      )}
      {tab === "permissions" && <CatalogueTab roles={roles} permissions={permissions} />}
      {tab === "matrix" && (
        <MatrixTab
          roles={roles}
          permissions={permissions}
          own={own}
          canManage={canManage}
          audience={matrixAudience}
          onAudience={setMatrixAudience}
          onDone={done}
          onStale={router.refresh}
        />
      )}

      <ActionDialog
        open={modal?.kind === "create" || modal?.kind === "edit"}
        onClose={() => setModal(null)}
        title={modal?.kind === "edit" ? `Edit ${modal.role.name}` : "New role"}
        description={
          modal?.kind === "edit"
            ? "Change the role's name and description. Its code and audience stay as they are."
            : "Name the role and choose who it's for. Start from an existing role's permissions, then adjust them in the matrix."
        }
      >
        {(modal?.kind === "create" || modal?.kind === "edit") && (
          <RoleForm
            role={
              modal.kind === "edit"
                ? (roles.find((role) => role.id === modal.role.id) ?? modal.role)
                : null
            }
            roles={roles}
            onDone={done}
            onStale={router.refresh}
            onClose={() => setModal(null)}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        open={modal?.kind === "delete"}
        onClose={() => setModal(null)}
        onStale={router.refresh}
        title={modal?.kind === "delete" ? `Delete ${modal.role.name}?` : ""}
        effect="The role is removed for good. Only a custom role that nobody holds can be deleted."
        confirmLabel="Delete role"
        successMessage="Role deleted"
        tone="danger"
        onConfirm={({ idempotencyKey }) =>
          modal?.kind === "delete"
            ? deleteRoleAction({
                roleId: modal.role.id,
                // The version now shown: after a refused stale edit the page holds the fresh role.
                updatedAt: (roles.find((role) => role.id === modal.role.id) ?? modal.role)
                  .updatedAt,
                idempotencyKey,
              })
            : Promise.resolve({ success: false, message: "Nothing to delete" })
        }
        onDone={done}
      />
    </div>
  );
}

function RolesTab({
  roles,
  own,
  canManage,
  onCreate,
  onEdit,
  onPermissions,
  onDelete,
}: {
  roles: RoleView[];
  own: ReadonlySet<number>;
  canManage: boolean;
  onCreate: () => void;
  onEdit: (role: RoleView) => void;
  onPermissions: (role: RoleView) => void;
  onDelete: (role: RoleView) => void;
}) {
  const [search, setSearch] = useState("");
  const [audience, setAudience] = useState("");
  const columns = withSortValues<RoleView, DataColumn<RoleView>>(
    {
      role: (role) => role.name.toLowerCase(),
      audience: (role) => role.audience,
      permissions: (role) => role.permissions.length,
      members: (role) => role.memberCount,
    },
    [
      {
        id: "role",
        header: "Role",
        cell: (role) => (
          <span className="flex flex-col">
            <span className="flex items-center gap-2 font-semibold">
              {role.name}
              {own.has(role.id) && (
                <span title="You hold this role" className="text-psp-muted">
                  <Lock size={14} aria-label="You hold this role" />
                </span>
              )}
            </span>
            <span className="font-mono text-[12.5px] text-psp-body">{role.code}</span>
          </span>
        ),
      },
      {
        id: "description",
        header: "Description",
        cell: (role) => (
          <span className="text-[13.5px] text-psp-ink-soft">{role.description ?? "—"}</span>
        ),
      },
      { id: "audience", header: "For", cell: (role) => AUDIENCE_LABEL[role.audience] },
      {
        id: "permissions",
        header: "Permissions",
        className: "text-right",
        cell: (role) => role.permissions.length,
      },
      {
        id: "members",
        header: "Held by",
        className: "text-right",
        cell: (role) => role.memberCount,
      },
      {
        id: "type",
        header: "Type",
        cell: (role) => (
          <StatusBadge tone={role.isSystem ? "info" : "neutral"}>
            {role.isSystem ? "Built-in" : "Custom"}
          </StatusBadge>
        ),
      },
    ]
  );
  const term = search.trim().toLowerCase();
  const filtered = roles.filter(
    (role) =>
      (!audience || role.audience === audience) &&
      (!term || role.name.toLowerCase().includes(term) || role.code.toLowerCase().includes(term))
  );
  const { rows, sorting } = useClientSort(filtered, columns);
  return (
    <>
      <ListToolbar
        search={{
          value: search,
          onChange: setSearch,
          label: "Search roles",
          placeholder: "Search by name or code",
        }}
        filters={
          <label>
            <span className="sr-only">Audience</span>
            <select
              value={audience}
              onChange={(event) => setAudience(event.target.value)}
              className={toolbarSelectClass}
            >
              <option value="">Staff and merchant roles</option>
              <option value="STAFF">Staff roles</option>
              <option value="MERCHANT">Merchant roles</option>
            </select>
          </label>
        }
        actions={
          canManage && (
            <Button variant="accent" size="lg" className="h-11 px-4" onClick={onCreate}>
              <Plus />
              New role
            </Button>
          )
        }
      />
      <section className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white">
        <DataTable
          framed={false}
          look="modern"
          label="Roles"
          columns={columns}
          rows={rows}
          {...sorting}
          getRowId={(role) => role.id}
          filtered={Boolean(term || audience)}
          rowActions={(role) => {
            const locked = lockReason(role, own);
            return (
              <RowActions
                label={role.name}
                actions={[
                  {
                    label: "Edit details",
                    icon: Pencil,
                    disabled: !canManage || Boolean(locked),
                    onSelect: () => onEdit(role),
                  },
                  {
                    label: "View permissions",
                    icon: KeyRound,
                    onSelect: () => onPermissions(role),
                  },
                  {
                    label: "Delete role",
                    icon: Trash2,
                    destructive: true,
                    disabled:
                      !canManage || Boolean(locked) || role.isSystem || role.memberCount > 0,
                    onSelect: () => onDelete(role),
                  },
                ]}
              />
            );
          }}
        />
      </section>
    </>
  );
}

function CatalogueTab({
  roles,
  permissions,
}: {
  roles: RoleView[];
  permissions: PermissionView[];
}) {
  const [search, setSearch] = useState("");
  const term = search.trim().toLowerCase();
  const holders = (code: string) => roles.filter((role) => role.permissions.includes(code));
  return (
    <>
      <ListToolbar
        search={{
          value: search,
          onChange: setSearch,
          label: "Search permissions",
          placeholder: "Search by name or code",
        }}
      />
      {AREAS.map((area) => {
        const items = permissions.filter(
          (permission) =>
            permission.area === area &&
            (!term ||
              permission.name.toLowerCase().includes(term) ||
              permission.code.includes(term))
        );
        if (!items.length) return null;
        return (
          <section
            key={area}
            aria-label={area}
            className="card-shade overflow-hidden rounded-2xl border border-psp-line bg-white"
          >
            <h2 className="border-b border-psp-divider bg-psp-neutral-soft px-5 py-3 font-heading text-[15px] font-bold">
              {area}
            </h2>
            <ul className="divide-y divide-psp-divider">
              {items.map((permission) => (
                <li
                  key={permission.code}
                  className="flex flex-wrap items-start justify-between gap-3 px-5 py-3"
                >
                  <span className="flex min-w-0 flex-col">
                    <span className="font-semibold">{permission.name}</span>
                    <span className="font-mono text-[12.5px] text-psp-body">{permission.code}</span>
                  </span>
                  <span className="flex max-w-[60%] flex-wrap justify-end gap-1.5">
                    {holders(permission.code).map((role) => (
                      <span
                        key={role.id}
                        className="rounded-full border border-psp-line bg-psp-surface px-2.5 py-0.5 text-[12px] text-psp-ink-soft"
                      >
                        {role.name}
                      </span>
                    ))}
                    {!holders(permission.code).length && (
                      <span className="text-[12.5px] text-psp-muted">No role</span>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function MatrixTab({
  roles,
  permissions,
  own,
  canManage,
  audience,
  onAudience,
  onDone,
  onStale,
}: {
  roles: RoleView[];
  permissions: PermissionView[];
  own: ReadonlySet<number>;
  canManage: boolean;
  audience: Audience;
  onAudience: (audience: Audience) => void;
  onDone: (message: string) => void;
  onStale: () => void;
}) {
  const saved = useMemo(
    () => new Set(roles.flatMap((role) => role.permissions.map((code) => cellKey(role.id, code)))),
    [roles]
  );
  // The user's toggles only, laid over what is saved now (see withEdits).
  const [edits, setEdits] = useState<Map<string, boolean>>(() => new Map());
  const draft = withEdits(saved, edits);
  const [reviewing, setReviewing] = useState(false);
  const columns = roles.filter((role) => role.audience === audience);
  const rows = permissions.filter((permission) => permission.audience === audience);
  const changes = matrixChanges(roles, saved, draft);
  const changedCells = changes.reduce(
    (sum, change) => sum + change.grant.length + change.revoke.length,
    0
  );
  const toggle = (roleId: number, code: string) =>
    setEdits((current) => {
      const next = new Map(current);
      const cell = cellKey(roleId, code);
      const wanted = !draft.has(cell);
      // Back to what is saved: no edit left for this cell.
      if (wanted === saved.has(cell)) next.delete(cell);
      else next.set(cell, wanted);
      return next;
    });

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedFilter
          label="Roles for"
          value={audience}
          onChange={(value) => onAudience(value as Audience)}
          options={[
            { value: "STAFF", label: "Staff roles" },
            { value: "MERCHANT", label: "Merchant roles" },
          ]}
        />
        {canManage && (
          <p className="text-[13px] text-psp-body">
            <Lock size={13} className="mr-1 inline" aria-hidden="true" />
            Roles you hold are locked, so nobody widens their own access.
          </p>
        )}
      </div>
      <section
        className="card-shade overflow-x-auto rounded-2xl border border-psp-line bg-white"
        aria-label="Permission matrix"
      >
        <table className="w-full min-w-[720px] border-collapse text-[13.5px]">
          <thead className="sticky top-0 bg-psp-brand-soft">
            <tr>
              <th scope="col" className="min-w-[240px] px-4 py-3 text-left font-semibold">
                Permission
              </th>
              {columns.map((role) => (
                <th
                  key={role.id}
                  scope="col"
                  className="px-2 py-3 text-center align-bottom font-semibold"
                >
                  <span className="inline-flex flex-col items-center gap-1">
                    {own.has(role.id) && <Lock size={13} aria-label="You hold this role" />}
                    <span className="max-w-[110px] leading-tight">{role.name}</span>
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          {AREAS.map((area) => {
            const items = rows.filter((permission) => permission.area === area);
            if (!items.length) return null;
            return (
              <tbody key={area}>
                <tr>
                  <th
                    scope="rowgroup"
                    colSpan={columns.length + 1}
                    className="border-t border-psp-divider bg-psp-surface px-4 py-2 text-left text-[12px] font-semibold tracking-[.1em] text-psp-ink-soft uppercase"
                  >
                    {area}
                  </th>
                </tr>
                {items.map((permission) => (
                  <tr key={permission.code} className="border-t border-psp-divider">
                    <th scope="row" className="px-4 py-2.5 text-left font-normal">
                      <span className="block font-semibold">{permission.name}</span>
                      <span className="font-mono text-[12px] text-psp-body">{permission.code}</span>
                    </th>
                    {columns.map((role) => {
                      const cell = cellKey(role.id, permission.code);
                      const changed = draft.has(cell) !== saved.has(cell);
                      const locked = !canManage || Boolean(lockReason(role, own));
                      return (
                        <td
                          key={role.id}
                          className={cn("px-2 py-2.5 text-center", changed && "bg-psp-accent-soft")}
                        >
                          <input
                            type="checkbox"
                            checked={draft.has(cell)}
                            disabled={locked}
                            onChange={() => toggle(role.id, permission.code)}
                            aria-label={`${permission.name} for ${role.name}`}
                            className="size-4 accent-psp-brand disabled:opacity-50"
                          />
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            );
          })}
        </table>
      </section>
      {changedCells > 0 && (
        <div
          role="status"
          className="sticky bottom-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-psp-accent bg-white px-5 py-3 shadow-lg"
        >
          <span className="font-semibold">
            {changedCells} unsaved change{changedCells === 1 ? "" : "s"} across {changes.length}{" "}
            role
            {changes.length === 1 ? "" : "s"}
          </span>
          <span className="flex gap-2">
            <Button variant="outline" onClick={() => setEdits(new Map())}>
              Discard
            </Button>
            <Button onClick={() => setReviewing(true)}>Review and save</Button>
          </span>
        </div>
      )}
      <ActionDialog
        open={reviewing}
        onClose={() => setReviewing(false)}
        title="Review permission changes"
        description="These change what people holding each role can do, as soon as you save. Every change is recorded in the audit log."
        size="wide"
      >
        {reviewing && (
          <ReviewBody
            roles={roles}
            permissions={permissions}
            changes={changes}
            onDone={(message) => {
              setReviewing(false);
              setEdits(new Map());
              onDone(message);
            }}
            onStale={onStale}
            onClose={() => setReviewing(false)}
          />
        )}
      </ActionDialog>
    </>
  );
}

function ReviewBody({
  roles,
  permissions,
  changes,
  onDone,
  onStale,
  onClose,
}: {
  roles: RoleView[];
  permissions: PermissionView[];
  changes: ReturnType<typeof matrixChanges>;
  onDone: (message: string) => void;
  onStale: () => void;
  onClose: () => void;
}) {
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale });
  const nameOf = (code: string) =>
    permissions.find((permission) => permission.code === code)?.name ?? code;
  const builtIn = changes.filter(
    (change) => roles.find((role) => role.id === change.role_id)?.isSystem
  );
  return (
    <div className="flex flex-col gap-4">
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
        </p>
      )}
      {builtIn.length > 0 && (
        <p className="rounded-xl bg-psp-warning-soft px-4 py-3 text-[13.5px] text-psp-warning">
          You&apos;re changing {builtIn.length} built-in role{builtIn.length === 1 ? "" : "s"}. They
          carry the spec&apos;s separation of duties (for example payout operator and approver);
          check you&apos;re not giving one role both making and approving.
        </p>
      )}
      <ul className="flex max-h-72 flex-col gap-3 overflow-y-auto">
        {changes.map((change) => {
          const role = roles.find((candidate) => candidate.id === change.role_id)!;
          return (
            <li
              key={change.role_id}
              className="rounded-xl border border-psp-line p-3 text-[13.5px]"
            >
              <p className="mb-1.5 font-semibold">
                {role.name}{" "}
                <span className="font-normal text-psp-body">· held by {role.memberCount}</span>
              </p>
              <ul className="flex flex-col gap-1">
                {change.grant.map((code) => (
                  <li key={code} className="text-psp-success">
                    + Grant {nameOf(code)}
                  </li>
                ))}
                {change.revoke.map((code) => (
                  <li key={code} className="text-psp-danger">
                    − Revoke {nameOf(code)}
                  </li>
                ))}
              </ul>
            </li>
          );
        })}
      </ul>
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button
          disabled={submit.busy}
          onClick={() =>
            void submit.run(
              saveMatrixAction({ changes, idempotencyKey: submission.keyFor(changes) }),
              "Permissions saved"
            )
          }
        >
          {submit.busy ? "Saving…" : "Save changes"}
        </Button>
      </div>
    </div>
  );
}

function RoleForm({
  role,
  roles,
  onDone,
  onStale,
  onClose,
}: {
  role: RoleView | null;
  roles: RoleView[];
  onDone: (message: string) => void;
  onStale: () => void;
  onClose: () => void;
}) {
  const [code, setCode] = useState("");
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [audience, setAudience] = useState<Audience>("STAFF");
  const [startFrom, setStartFrom] = useState("");
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale });
  const errors = submit.fieldErrors;
  const field = (
    label: string,
    error: string | undefined,
    input: React.ReactNode,
    hint?: string
  ) => (
    <label className="flex flex-col gap-1.5 text-sm font-semibold text-psp-ink-soft">
      {label}
      {input}
      {(error ?? hint) && (
        <span
          className={cn("text-[12.5px] font-normal", error ? "text-psp-danger" : "text-psp-muted")}
        >
          {error ?? hint}
        </span>
      )}
    </label>
  );
  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (submit.busy) return;
        if (role) {
          const body = { name, description };
          void submit.run(
            updateRoleAction({
              roleId: role.id,
              ...body,
              updatedAt: role.updatedAt,
              idempotencyKey: submission.keyFor(body),
            }),
            `${name} saved`
          );
        } else {
          const permissions =
            roles.find((candidate) => String(candidate.id) === startFrom)?.permissions ?? [];
          const body = {
            code: code.trim().toUpperCase(),
            name,
            description,
            audience,
            permissions,
          };
          void submit.run(
            createRoleAction({ ...body, idempotencyKey: submission.keyFor(body) }),
            `${name} created`
          );
        }
      }}
    >
      {submit.error && (
        <p role="alert" className="text-[13.5px] text-psp-danger">
          {submit.error}
        </p>
      )}
      {!role &&
        field(
          "Code",
          errors.code,
          <input
            value={code}
            onChange={(event) => setCode(event.target.value.toUpperCase())}
            placeholder="e.g. PSP_RISK_ANALYST"
            className={cn(fieldClass, "font-mono")}
          />,
          "Capitals, digits and underscores. It can't change later."
        )}
      {field(
        "Name",
        errors.name,
        <input
          value={name}
          onChange={(event) => setName(event.target.value)}
          className={fieldClass}
        />
      )}
      {field(
        "Description",
        errors.description,
        <textarea
          rows={2}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          className={cn(fieldClass, "resize-y")}
        />
      )}
      {!role && (
        <>
          {field(
            "For",
            errors.audience,
            <select
              value={audience}
              onChange={(event) => {
                setAudience(event.target.value as Audience);
                setStartFrom("");
              }}
              className={fieldClass}
            >
              <option value="STAFF">Staff (back office)</option>
              <option value="MERCHANT">Merchant users</option>
            </select>
          )}
          {field(
            "Start from",
            undefined,
            <select
              value={startFrom}
              onChange={(event) => setStartFrom(event.target.value)}
              className={fieldClass}
            >
              <option value="">No permissions</option>
              {roles
                .filter((candidate) => candidate.audience === audience)
                .map((candidate) => (
                  <option key={candidate.id} value={candidate.id}>
                    {`${candidate.name}'s permissions (${candidate.permissions.length})`}
                  </option>
                ))}
            </select>,
            "Copies that role's permissions now; the two roles are independent afterwards."
          )}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : role ? "Save" : "Create role"}
        </Button>
      </div>
    </form>
  );
}

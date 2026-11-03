"use client";
import { fieldClass } from "@/components/ui/form-styles";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { PhoneField } from "@/components/ui/phone-field";
import type { FormEvent } from "react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { createUserAction, setUserRoleAction, updateUserAction } from "../actions";
import type { RoleView, UserRoleView, UserView } from "../api";

type Done = (message: string) => void;

/** Adds a staff account, or edits one when `user` is given. Blank contacts keep their value. */
export function StaffDialog({
  open,
  user,
  onClose,
  onDone,
}: {
  open: boolean;
  user: UserView | null;
  onClose: () => void;
  onDone: Done;
}) {
  const submit = useActionSubmit(onDone);
  const errors = submit.fieldErrors;
  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const firstName = String(form.get("firstName") ?? "");
    const middleName = String(form.get("middleName") ?? "").trim();
    const lastName = String(form.get("lastName") ?? "");
    const email = String(form.get("email") ?? "");
    const phoneNumber = String(form.get("phoneNumber") ?? "");
    void submit.run(
      user
        ? updateUserAction({
            id: user.id,
            firstName,
            // Clearing the box clears a saved middle name.
            ...(middleName || user.middle_name ? { middleName: middleName || null } : {}),
            lastName,
            ...(email ? { email } : {}),
            ...(phoneNumber ? { phoneNumber } : {}),
          })
        : createUserAction({
            firstName,
            middleName: middleName || undefined,
            lastName,
            username: String(form.get("username") ?? ""),
            email: email || undefined,
            phoneNumber: phoneNumber || undefined,
          }),
      user ? "Staff details saved." : "Staff member added."
    );
  }
  return (
    <ActionDialog
      open={open}
      busy={submit.busy}
      onClose={() => {
        submit.clearError();
        onClose();
      }}
      size="large"
      title={user ? "Edit staff member" : "Add user"}
      description={
        user
          ? "Update this staff member's details. Changes are audited."
          : "Create a staff account. They'll receive an invitation to set their password."
      }
      error={submit.error}
    >
      {/* The action's messages, shown under each field, replace the browser's own checks. */}
      <form onSubmit={send} noValidate className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <FormField label="First name" name="firstName" errors={errors} required>
          <input
            {...fieldProps(errors, "firstName")}
            defaultValue={user?.first_name ?? ""}
            required
            maxLength={80}
            placeholder="e.g. Amina"
            autoComplete="off"
          />
        </FormField>
        <FormField label="Middle name" name="middleName" errors={errors}>
          <input
            {...fieldProps(errors, "middleName")}
            defaultValue={user?.middle_name ?? ""}
            maxLength={80}
            placeholder="Optional"
            autoComplete="off"
          />
        </FormField>
        <FormField label="Last name" name="lastName" errors={errors} required>
          <input
            {...fieldProps(errors, "lastName")}
            defaultValue={user?.last_name ?? ""}
            required
            maxLength={80}
            placeholder="e.g. Wekesa"
            autoComplete="off"
          />
        </FormField>
        {user ? (
          <FormField
            label="Username"
            name="username"
            errors={errors}
            hint="Usernames can't be changed."
          >
            <input {...fieldProps(errors, "username")} value={user.username} disabled readOnly />
          </FormField>
        ) : (
          <FormField
            label="Username"
            name="username"
            errors={errors}
            required
            hint="Letters, numbers, dots, dashes and underscores."
          >
            <input
              {...fieldProps(errors, "username")}
              required
              minLength={3}
              maxLength={60}
              pattern="[a-zA-Z0-9._-]+"
              placeholder="e.g. amina.wekesa"
              autoComplete="off"
            />
          </FormField>
        )}
        <FormField label="Email" name="email" errors={errors}>
          <input
            {...fieldProps(errors, "email")}
            type="email"
            maxLength={160}
            placeholder={user ? (user.email ?? "Leave blank to keep current") : "name@creaw.org"}
            autoComplete="off"
          />
        </FormField>
        <FormField
          label="Phone number"
          name="phoneNumber"
          errors={errors}
          hint={user ? "Leave blank to keep the current number." : "Kenyan by default."}
        >
          <PhoneField
            name="phoneNumber"
            errors={errors}
            placeholder={user?.phone_number ?? undefined}
          />
        </FormField>
        <div>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={submit.busy}>
            {submit.busy ? "Saving…" : user ? "Save changes" : "Add user"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}

/** Lists a user's role grants and grants or revokes one, globally or per pillar. */
export function RoleGrantsDialog({
  user,
  grants,
  roles,
  pillars,
  roleName,
  scopeOf,
  isSelf,
  onClose,
  onDone,
}: {
  user: UserView | null;
  grants: UserRoleView[];
  roles: RoleView[];
  pillars: { id: number; name: string }[];
  roleName: (roleId: number) => string;
  scopeOf: (grant: UserRoleView) => string;
  /** Users may not revoke their own grants (the server enforces this too). */
  isSelf: boolean;
  onClose: () => void;
  onDone: Done;
}) {
  const submit = useActionSubmit(onDone);
  function grant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user) return;
    const form = new FormData(event.currentTarget);
    void submit.run(
      setUserRoleAction({
        userId: user.id,
        roleId: Number(form.get("roleId")),
        pillarId: Number(form.get("pillarId")) || null,
        enabled: true,
      }),
      "Role grant saved."
    );
  }
  return (
    <ActionDialog
      open={user !== null}
      busy={submit.busy}
      onClose={() => {
        submit.clearError();
        onClose();
      }}
      title={user && `Role grants · ${user.first_name} ${user.last_name}`}
      description="Assign a role globally or within one pillar. Grant changes take effect immediately."
      error={submit.error}
      className="max-h-[85dvh] overflow-y-auto"
    >
      <div className="space-y-2">
        {grants.map((row) => (
          <div
            key={row.id}
            className="flex items-center justify-between gap-3 rounded-lg border p-2 text-sm"
          >
            <span>
              <strong>{roleName(row.role_id)}</strong>
              <span className="block text-xs text-creaw-faint">{scopeOf(row)}</span>
            </span>
            <Button
              size="sm"
              variant="outline"
              disabled={submit.busy || isSelf}
              onClick={() =>
                user &&
                void submit.run(
                  setUserRoleAction({
                    userId: user.id,
                    roleId: row.role_id,
                    pillarId: row.pillar_id,
                    enabled: false,
                  }),
                  "Role revoked."
                )
              }
            >
              Revoke
            </Button>
          </div>
        ))}
      </div>
      <form onSubmit={grant} className="space-y-3 border-t pt-3">
        <label className="block text-sm">
          Role
          <select name="roleId" required className={fieldClass}>
            {roles
              .filter((role) => !role.is_deleted && role.status === "ACTIVE")
              .map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
          </select>
        </label>
        <label className="block text-sm">
          Scope
          <select name="pillarId" className={fieldClass}>
            <option value="">System-wide</option>
            {pillars.map((pillar) => (
              <option key={pillar.id} value={pillar.id}>
                {pillar.name}
              </option>
            ))}
          </select>
        </label>
        <Button type="submit" disabled={submit.busy || roles.length === 0}>
          Grant role
        </Button>
      </form>
    </ActionDialog>
  );
}

/** Disables or reactivates an account; history stays in the audit log either way. */
export function AccountStatusDialog({
  user,
  onClose,
  onDone,
}: {
  user: UserView | null;
  onClose: () => void;
  onDone: Done;
}) {
  const submit = useActionSubmit(onDone);
  const active = user?.status === "ACTIVE";
  return (
    <ActionDialog
      open={user !== null}
      busy={submit.busy}
      onClose={() => {
        submit.clearError();
        onClose();
      }}
      title={active ? "Disable account?" : "Reactivate account?"}
      description={
        user &&
        `${user.first_name} ${user.last_name} ${active ? "will lose access immediately. The account remains in the audit history." : "will regain access under existing role grants."}`
      }
      error={submit.error}
    >
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button
          variant={active ? "destructive" : "default"}
          disabled={submit.busy}
          onClick={() =>
            user &&
            void submit.run(
              updateUserAction({
                id: user.id,
                firstName: user.first_name,
                lastName: user.last_name,
                status: active ? "DISABLED" : "ACTIVE",
              }),
              active ? "Account disabled." : "Account reactivated."
            )
          }
        >
          {active ? "Disable account" : "Reactivate account"}
        </Button>
      </div>
    </ActionDialog>
  );
}

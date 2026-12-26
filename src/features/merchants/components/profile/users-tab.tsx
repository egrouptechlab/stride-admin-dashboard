"use client";
import { useState } from "react";
import { formatStoredPhone } from "@/lib/phone";
import { useRouter } from "next/navigation";
import {
  Ban,
  Globe,
  KeyRound,
  LockOpen,
  Pencil,
  Trash2,
  UserCheck,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { RowActions } from "@/components/data-table/row-actions";
import { ActionDialog } from "@/components/ui/action-dialog";
import { AlertBanner } from "@/components/ui/alert-banner";
import { Button } from "@/components/ui/button";
import { ConfirmActionDialog } from "@/components/ui/confirm-action-dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { SectionTitle } from "@/components/ui/record-parts";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { useSubmissionKey } from "@/components/ui/use-submission-key";

import { statusLook } from "@/lib/status";
import { formatEatDate } from "@/lib/time";
import type { MerchantProfile } from "../../model";
import {
  createMerchantUserAction,
  merchantUserAction,
  updateUserAction,
} from "../../setup-actions";
import {
  PORTAL_ACCESS_LOOKS,
  ROLE_NAMES,
  USER_LOOKS,
  type AccessList,
  type MerchantUserView,
  type RoleOption,
} from "../../setup-model";
import { formValues, type Done } from "./setup-parts";

type UserAction =
  | "SUSPEND"
  | "REACTIVATE"
  | "REMOVE"
  | "UNLOCK"
  | "PASSWORD_CHANGE"
  | "RESEND_CREDENTIALS"
  | "GRANT_PORTAL_ACCESS"
  | "BLOCK_PORTAL_ACCESS";

/**
 * The merchant's users (spec ONB-09): create (a known person is reused), merchant roles only and
 * per merchant, suspend or remove from this merchant, unlock, force a password change.
 */
export function UsersTab({
  profile,
  users,
  canEdit,
  identityMode = false,
  onDone,
}: {
  profile: MerchantProfile;
  users: AccessList<MerchantUserView> | null;
  canEdit: boolean;
  identityMode?: boolean;
  onDone: Done;
}) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<MerchantUserView | null>(null);
  const [acting, setActing] = useState<{ user: MerchantUserView; action: UserAction } | null>(null);
  if (users === null)
    return (
      <AlertBanner tone="warning">
        The merchant&apos;s users could not be loaded. Refresh the page to try again.
      </AlertBanner>
    );
  const close = (reset: () => void) => (message: string) => {
    reset();
    onDone(message);
  };
  const confirmText = acting ? confirmCopy(acting.user, acting.action, profile.tradingName) : null;

  return (
    <div className="flex flex-col gap-3">
      <SectionTitle
        note={
          canEdit ? (
            <Button variant="outline" size="sm" onClick={() => setCreating(true)}>
              <UserPlus aria-hidden="true" />
              Add user
            </Button>
          ) : undefined
        }
      >
        Users ({users.total})
      </SectionTitle>
      {users.total > users.items.length && (
        <AlertBanner tone="info">
          Showing the first {users.items.length} of {users.total} users.
        </AlertBanner>
      )}
      <p className="text-note text-psp-muted">
        People who sign in to Stride Pay for merchants for {profile.tradingName}. Roles apply at
        this merchant only; a merchant admin adds the rest of the team once the merchant is live.
      </p>
      {users.items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-psp-line-strong px-4 py-6 text-center text-body text-psp-body">
          No users yet. Add the merchant&apos;s first admin.
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {users.items.map((user) => {
            const look = statusLook(USER_LOOKS, user.status);
            const portalLook = statusLook(
              PORTAL_ACCESS_LOOKS,
              user.portalAccessStatus ?? "NOT_GRANTED"
            );
            return (
              <li
                key={user.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-psp-line surface-card p-4"
              >
                <div className="flex min-w-0 flex-col gap-1 text-body text-psp-body">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="text-title font-semibold text-psp-ink">{user.name}</span>
                    <StatusBadge tone={look.tone}>{look.label}</StatusBadge>
                    {user.owner && <StatusBadge tone="info">Owner</StatusBadge>}
                    {user.locked && <StatusBadge tone="danger">Locked</StatusBadge>}
                    {user.passwordChangeRequired && (
                      <StatusBadge tone="warning">Awaiting password change</StatusBadge>
                    )}
                  </p>
                  {user.username && (
                    <p className="font-mono text-note text-psp-muted">@{user.username}</p>
                  )}
                  {user.jobTitle && (
                    <p className="font-semibold text-psp-ink-soft">{user.jobTitle}</p>
                  )}
                  <p className="break-all">
                    {[user.email, formatStoredPhone(user.phone)].filter(Boolean).join(" · ")}
                  </p>
                  <p className="flex flex-wrap gap-1.5">
                    {user.roles.map((code) => (
                      <StatusBadge key={code}>{ROLE_NAMES[code] ?? code}</StatusBadge>
                    ))}
                  </p>
                  {user.statusDescription && (
                    <p className="text-note text-psp-muted">Reason: {user.statusDescription}</p>
                  )}
                  {identityMode && (
                    <p className="flex flex-wrap items-center gap-1.5 text-note text-psp-muted">
                      Portal access
                      <StatusBadge tone={portalLook.tone}>{portalLook.label}</StatusBadge>
                    </p>
                  )}
                  {identityMode && user.portalAccessStatusDescription && (
                    <p className="text-note text-psp-muted">
                      Portal access reason: {user.portalAccessStatusDescription}
                    </p>
                  )}
                  <p className="text-note text-psp-faint">
                    {user.createdBy
                      ? `Created by ${user.createdBy.name} on ${formatEatDate(user.createdBy.at)}`
                      : `Added ${formatEatDate(user.createdAt)}`}
                  </p>
                </div>
                {canEdit && (
                  <RowActions
                    label={user.name}
                    actions={[
                      { label: "Change roles", icon: Pencil, onSelect: () => setEditing(user) },
                      user.status === "SUSPENDED"
                        ? {
                            label: "Reactivate",
                            icon: UserCheck,
                            onSelect: () => setActing({ user, action: "REACTIVATE" }),
                          }
                        : {
                            label: "Suspend",
                            icon: UserMinus,
                            onSelect: () => setActing({ user, action: "SUSPEND" }),
                          },
                      ...(user.locked
                        ? [
                            {
                              label: "Unlock sign-in",
                              icon: LockOpen,
                              onSelect: () => setActing({ user, action: "UNLOCK" }),
                            },
                          ]
                        : []),
                      ...(identityMode && user.status === "ACTIVE"
                        ? [
                            {
                              label: "Reset and resend credentials",
                              icon: KeyRound,
                              onSelect: () =>
                                setActing({ user, action: "RESEND_CREDENTIALS" as const }),
                            },
                          ]
                        : []),
                      ...(user.passwordChangeRequired
                        ? []
                        : [
                            {
                              label: "Require a new password",
                              icon: KeyRound,
                              onSelect: () => setActing({ user, action: "PASSWORD_CHANGE" }),
                            },
                          ]),
                      ...(identityMode
                        ? [
                            user.portalAccessStatus === "ACTIVE"
                              ? {
                                  label: "Block portal access",
                                  icon: Ban,
                                  onSelect: () =>
                                    setActing({ user, action: "BLOCK_PORTAL_ACCESS" as const }),
                                }
                              : {
                                  label: "Grant portal access",
                                  icon: Globe,
                                  onSelect: () =>
                                    setActing({ user, action: "GRANT_PORTAL_ACCESS" as const }),
                                },
                          ]
                        : []),
                      {
                        label: "Remove from merchant",
                        icon: Trash2,
                        destructive: true,
                        onSelect: () => setActing({ user, action: "REMOVE" }),
                      },
                    ]}
                  />
                )}
              </li>
            );
          })}
        </ul>
      )}

      <ActionDialog
        open={creating}
        onClose={() => setCreating(false)}
        title="Create a user"
        description="They receive their username and a temporary password by SMS, or by email when no phone is given, then change it at sign-in. An existing person is linked, not duplicated."
        size="wide"
      >
        {creating && (
          <UserForm
            merchantId={profile.id}
            roles={users.roles}
            user={null}
            onClose={() => setCreating(false)}
            onDone={close(() => setCreating(false))}
          />
        )}
      </ActionDialog>
      <ActionDialog
        open={editing !== null}
        onClose={() => setEditing(null)}
        title={`Roles for ${editing?.name ?? ""}`}
        description={`At ${profile.tradingName} only. Their roles at other merchants don't change.`}
      >
        {editing && (
          <UserForm
            merchantId={profile.id}
            roles={users.roles}
            user={editing}
            onClose={() => setEditing(null)}
            onDone={close(() => setEditing(null))}
          />
        )}
      </ActionDialog>
      <ConfirmActionDialog
        open={acting !== null}
        onClose={() => setActing(null)}
        question={confirmText?.title ?? ""}
        effect={confirmText?.effect ?? ""}
        confirmLabel={confirmText?.label ?? ""}
        successMessage={confirmText?.done ?? ""}
        tone={
          acting?.action === "SUSPEND" ||
          acting?.action === "REMOVE" ||
          acting?.action === "BLOCK_PORTAL_ACCESS"
            ? "danger"
            : "default"
        }
        reason={
          acting?.action === "SUSPEND" ||
          acting?.action === "REACTIVATE" ||
          acting?.action === "GRANT_PORTAL_ACCESS" ||
          acting?.action === "BLOCK_PORTAL_ACCESS"
            ? { label: "Reason", placeholder: "Recorded on the user and in the audit log" }
            : undefined
        }
        onConfirm={({ reason, idempotencyKey }) =>
          merchantUserAction({
            merchantId: profile.id,
            userId: acting?.user.id,
            action: acting?.action,
            reason,
            updatedAt: acting?.user.updatedAt,
            idempotencyKey,
          })
        }
        onDone={close(() => setActing(null))}
        onStale={router.refresh}
      />
    </div>
  );
}

function confirmCopy(user: MerchantUserView, action: UserAction, merchant: string) {
  switch (action) {
    case "SUSPEND":
      return {
        title: `Suspend ${user.name}?`,
        effect: `${user.name} can't sign in to ${merchant} until reactivated. Their access to other merchants doesn't change.`,
        label: "Suspend user",
        done: `${user.name} suspended`,
      };
    case "REACTIVATE":
      return {
        title: `Reactivate ${user.name}?`,
        effect: `${user.name} can sign in to ${merchant} again with their roles.`,
        label: "Reactivate user",
        done: `${user.name} reactivated`,
      };
    case "REMOVE":
      return {
        title: `Remove ${user.name} from ${merchant}?`,
        effect: `${user.name} loses access to ${merchant} and their roles here. Their account and other merchants stay as they are.`,
        label: "Remove user",
        done: `${user.name} removed`,
      };
    case "UNLOCK":
      return {
        title: `Unlock ${user.name}?`,
        effect: `Clears the lock after repeated failed sign-ins, so ${user.name} can try again now.`,
        label: "Unlock",
        done: `${user.name} unlocked`,
      };
    case "RESEND_CREDENTIALS":
      return {
        title: `Reset ${user.name}'s credentials?`,
        effect:
          "Their current password and sessions stop working. A new temporary password is emailed, and they must change it at sign-in.",
        label: "Reset and resend",
        done: `New credentials sent to ${user.name}`,
      };
    case "GRANT_PORTAL_ACCESS":
      return {
        title: `Grant ${user.name} portal access?`,
        effect: `${user.name} can sign in to the merchant portal. This is account-wide: it applies to every merchant ${user.name} belongs to, not just ${merchant}.`,
        label: "Grant portal access",
        done: `Portal access granted to ${user.name}`,
      };
    case "BLOCK_PORTAL_ACCESS":
      return {
        title: `Block ${user.name}'s portal access?`,
        effect: `${user.name} is signed out of the merchant portal at once and can't sign in again until unblocked. This is account-wide: it applies to every merchant ${user.name} belongs to, not just ${merchant}.`,
        label: "Block portal access",
        done: `Portal access blocked for ${user.name}`,
      };
    default:
      return {
        title: `Require a new password from ${user.name}?`,
        effect: `${user.name} sets a new password at their next sign-in, before anything else.`,
        label: "Require new password",
        done: `${user.name} will set a new password`,
      };
  }
}

function RoleChoices({
  roles,
  selected,
  errors,
}: {
  roles: RoleOption[];
  selected: string[];
  errors: Record<string, string>;
}) {
  return (
    <fieldset
      className="flex flex-col gap-1 sm:col-span-2"
      aria-describedby={errors.roles ? "roles-error" : undefined}
    >
      <legend className="text-note font-medium text-psp-ink-soft before:mr-0.5 before:text-psp-danger before:content-['*']">
        Roles
      </legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {roles.map((role) => (
          <label
            key={role.code}
            className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5"
          >
            <input
              type="checkbox"
              name="roles"
              value={role.code}
              defaultChecked={selected.includes(role.code)}
              className="mt-0.5 size-4 shrink-0 accent-primary"
            />
            <span className="flex flex-col gap-0.5">
              <span className="text-body font-medium text-psp-ink">{role.name}</span>
              {role.description && (
                <span className="text-caption text-psp-faint">{role.description}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      {errors.roles && (
        <span id="roles-error" className="text-note text-psp-danger">
          {errors.roles}
        </span>
      )}
      <span className="text-caption text-psp-faint">
        Money and access stay apart: an admin manages users and keys but can&apos;t approve payouts.
      </span>
    </fieldset>
  );
}

function UserForm({
  merchantId,
  roles,
  user,
  onClose,
  onDone,
}: {
  merchantId: number;
  roles: RoleOption[];
  user: MerchantUserView | null;
  onClose: () => void;
  onDone: Done;
}) {
  const router = useRouter();
  const submission = useSubmissionKey();
  const submit = useActionSubmit(onDone, { onStale: router.refresh });
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const fields = formValues(event.currentTarget);
        const values = { ...fields, roles: data.getAll("roles").map(String) };
        void submit.run(
          user
            ? updateUserAction({
                merchantId,
                userId: user.id,
                roles: values.roles,
                jobTitle: fields.jobTitle,
                updatedAt: user.updatedAt,
                idempotencyKey: submission.keyFor(values),
              })
            : createMerchantUserAction({
                ...values,
                merchantId,
                idempotencyKey: submission.keyFor(values),
              }),
          user ? "Roles saved" : `${fields.firstName} ${fields.lastName} created`
        );
      }}
    >
      {submit.error && (
        <p role="alert" className="text-body text-psp-danger sm:col-span-2">
          {submit.error}
        </p>
      )}
      {!user && (
        <>
          <FormField label="First name" name="firstName" errors={errors} required>
            <input {...fieldProps(errors, "firstName")} required maxLength={80} />
          </FormField>
          <FormField label="Last name" name="lastName" errors={errors} required>
            <input {...fieldProps(errors, "lastName")} required maxLength={80} />
          </FormField>
          <FormField label="Middle name" name="middleName" errors={errors}>
            <input {...fieldProps(errors, "middleName")} maxLength={80} />
          </FormField>
          <FormField
            label="Email"
            name="email"
            errors={errors}
            required
            hint="Initial credentials come here when no phone is given"
          >
            <input {...fieldProps(errors, "email")} type="email" required maxLength={254} />
          </FormField>
          <FormField
            label="Phone"
            name="phoneNumber"
            errors={errors}
            hint="Initial credentials go here by SMS. Kenyan numbers as 07…; others with their country code."
          >
            <input {...fieldProps(errors, "phoneNumber", true)} type="tel" maxLength={20} />
          </FormField>
        </>
      )}
      <FormField label="Job title" name="jobTitle" errors={errors}>
        <input
          {...fieldProps(errors, "jobTitle")}
          maxLength={80}
          defaultValue={user?.jobTitle ?? ""}
        />
      </FormField>
      <RoleChoices roles={roles} selected={user?.roles ?? []} errors={errors} />
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : user ? "Save roles" : "Create user"}
        </Button>
      </div>
    </form>
  );
}

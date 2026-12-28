"use client";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import type { RoleOption } from "@/features/staff/model";
import { createRoleAction, updateRoleAction } from "../actions";

/**
 * Creates a role (code, name, description), or edits an existing one's name and description —
 * its code is immutable once created, per identity. A stale edit (409) surfaces the action's own
 * "changed by someone else" message (action-result's `STALE_MESSAGE`); `onStale` reloads the
 * latest role so a retry starts from the current version.
 */
export function RoleFormDialog({
  open,
  role,
  onClose,
  onSaved,
  onStale,
}: {
  open: boolean;
  /** The role being edited; omit to create a new one. */
  role?: RoleOption;
  onClose: () => void;
  onSaved: (message: string) => void;
  onStale?: () => void;
}) {
  const submit = useActionSubmit((message) => onSaved(message), { onStale });
  return (
    <ActionDialog
      open={open}
      busy={submit.busy}
      onClose={onClose}
      title={role ? `Edit ${role.name}` : "New role"}
      description={
        role
          ? "Name and description. The role's code and permissions are managed separately."
          : "Give the role a code, name and description, then grant its permissions once it's created."
      }
      error={submit.error}
      dock="right"
      drawerWidth="wide"
    >
      {open && <RoleForm role={role} submit={submit} onClose={onClose} />}
    </ActionDialog>
  );
}

/** Mounted per open, so each open starts from the role's current details. */
function RoleForm({
  role,
  submit,
  onClose,
}: {
  role?: RoleOption;
  submit: ReturnType<typeof useActionSubmit>;
  onClose: () => void;
}) {
  const errors = submit.fieldErrors;
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        const data = Object.fromEntries(new FormData(event.currentTarget)) as Record<
          string,
          string
        >;
        void submit.run(
          role
            ? updateRoleAction({
                code: role.code,
                name: data.name,
                description: data.description,
                updatedAt: role.updatedAt,
              })
            : createRoleAction({
                code: data.code,
                name: data.name,
                description: data.description,
              }),
          role ? "Role details saved" : "Role created"
        );
      }}
    >
      {role ? (
        <div className="flex flex-col text-body font-semibold text-psp-ink-soft">
          Code
          <span className="mt-1.5 flex min-h-11 items-center font-mono text-body font-normal text-psp-body">
            {role.code}
          </span>
        </div>
      ) : (
        <FormField
          label="Code"
          name="code"
          errors={errors}
          required
          hint="Upper-case letters, digits and underscores, starting with a letter. It can't be changed later."
        >
          <input
            {...fieldProps(errors, "code")}
            required
            maxLength={40}
            autoComplete="off"
            spellCheck={false}
          />
        </FormField>
      )}
      <FormField label="Name" name="name" errors={errors} required>
        <input
          {...fieldProps(errors, "name")}
          defaultValue={role?.name}
          required
          maxLength={120}
          autoComplete="off"
        />
      </FormField>
      <FormField label="Description" name="description" errors={errors}>
        <textarea
          {...fieldProps(errors, "description")}
          defaultValue={role?.description ?? ""}
          rows={3}
          maxLength={255}
        />
      </FormField>
      <div>
        <Button type="button" variant="outline" onClick={onClose} disabled={submit.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={submit.busy}>
          {submit.busy ? "Saving…" : role ? "Save details" : "Create role"}
        </Button>
      </div>
    </form>
  );
}

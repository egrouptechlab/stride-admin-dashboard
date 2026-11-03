"use client";
import type { FormEvent } from "react";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { toCode } from "@/lib/codes";
import { Button } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/action-dialog";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { createRoleAction, updateRoleAction } from "../actions";
import type { RoleView } from "../api";

/** Creates a role, or edits `role`'s name and description when one is given. */
export function RoleDialog({
  open,
  role,
  onClose,
  onSaved,
}: {
  open: boolean;
  /** The role being edited; omit to create a new one. */
  role?: RoleView;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { busy, error, fieldErrors: errors, run, clearError } = useActionSubmit(onSaved);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const name = String(form.get("name") ?? "");
    const description = String(form.get("description") ?? "");
    void run(
      role
        ? updateRoleAction({ id: role.id, name, description })
        : createRoleAction({ code: String(form.get("code") ?? ""), name, description }),
      role ? "Role updated." : "Role created."
    );
  }

  return (
    <ActionDialog
      open={open}
      busy={busy}
      onClose={() => {
        clearError();
        onClose();
      }}
      size="wide"
      title={role ? "Edit role" : "New role"}
      description="Roles group permissions and can be assigned to staff within a pillar."
      error={error}
    >
      {/* The action's messages, shown under each field, replace the browser's own checks. */}
      <form onSubmit={submit} noValidate className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
        {role ? (
          <FormField label="Code" name="code" errors={errors} hint="Codes can't be changed.">
            <input {...fieldProps(errors, "code")} value={role.code} disabled readOnly />
          </FormField>
        ) : (
          <FormField
            label="Code"
            name="code"
            errors={errors}
            required
            hint="Capital letters, digits and underscores. Can't be changed later."
          >
            <input
              {...fieldProps(errors, "code")}
              required
              pattern="[A-Z][A-Z0-9_]+"
              maxLength={40}
              placeholder="e.g. PROGRAMME_OFFICER"
              autoComplete="off"
              // Typing becomes a code as you go: "test role" reads TEST_ROLE.
              onChange={(event) => {
                event.currentTarget.value = toCode(event.currentTarget.value);
              }}
            />
          </FormField>
        )}
        <FormField label="Name" name="name" errors={errors} required hint="Shown to staff.">
          <input
            {...fieldProps(errors, "name")}
            required
            minLength={2}
            maxLength={120}
            defaultValue={role?.name ?? ""}
            placeholder="e.g. Programme Officer"
            autoComplete="off"
          />
        </FormField>
        <FormField label="Description" name="description" errors={errors} className="sm:col-span-2">
          <textarea
            {...fieldProps(errors, "description")}
            rows={3}
            maxLength={500}
            defaultValue={role?.description ?? ""}
            placeholder="What this role is for and who should hold it"
          />
        </FormField>
        <div>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : role ? "Save changes" : "Create role"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}

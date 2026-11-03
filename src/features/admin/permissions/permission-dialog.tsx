"use client";
import { useId, type ChangeEvent, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ActionDialog } from "@/components/ui/action-dialog";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { toCode } from "@/lib/codes";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import { createPermissionAction } from "../actions";

/** Typing becomes a code as you go: "referral export" reads REFERRAL_EXPORT. */
const asCode = (event: ChangeEvent<HTMLInputElement>) => {
  event.currentTarget.value = toCode(event.currentTarget.value);
};

/** Adds a permission code to the catalogue. It grants nothing until assigned to a role. */
export function PermissionDialog({
  open,
  modules = [],
  onClose,
  onSaved,
}: {
  open: boolean;
  /** The catalogue's modules, offered as suggestions; a new module can still be typed. */
  modules?: readonly string[];
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const { busy, error, fieldErrors: errors, run, clearError } = useActionSubmit(onSaved);
  const moduleList = useId();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    void run(
      createPermissionAction({
        code: String(form.get("code") ?? ""),
        module: String(form.get("module") ?? ""),
        name: String(form.get("name") ?? ""),
        description: String(form.get("description") ?? ""),
      }),
      "Permission created. Add it to a role to enable access."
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
      title="New permission"
      description="Add a permission to the catalogue. The System Administrator receives it automatically."
      error={error}
    >
      {/* The action's messages, shown under each field, replace the browser's own checks. */}
      <form onSubmit={submit} noValidate className="grid gap-x-4 gap-y-4 sm:grid-cols-2">
        <FormField
          label="Code"
          name="code"
          errors={errors}
          required
          hint="Capital letters, digits and underscores."
        >
          <input
            {...fieldProps(errors, "code")}
            required
            pattern="[A-Z][A-Z0-9_]+"
            maxLength={60}
            placeholder="e.g. REFERRAL_EXPORT"
            autoComplete="off"
            onChange={asCode}
          />
        </FormField>
        <FormField
          label="Module"
          name="module"
          errors={errors}
          required
          hint="Pick an existing module or type a new one."
        >
          <input
            {...fieldProps(errors, "module")}
            required
            pattern="[A-Z][A-Z0-9_]+"
            maxLength={40}
            placeholder="e.g. REFERRAL"
            list={moduleList}
            autoComplete="off"
            onChange={asCode}
          />
          <datalist id={moduleList}>
            {modules.map((module) => (
              <option key={module} value={module} />
            ))}
          </datalist>
        </FormField>
        <FormField label="Name" name="name" errors={errors} required className="sm:col-span-2">
          <input
            {...fieldProps(errors, "name")}
            required
            minLength={2}
            maxLength={160}
            placeholder="e.g. Export referrals"
            autoComplete="off"
          />
        </FormField>
        <FormField label="Description" name="description" errors={errors} className="sm:col-span-2">
          <textarea
            {...fieldProps(errors, "description")}
            rows={3}
            maxLength={500}
            placeholder="What this permission lets a role do"
          />
        </FormField>
        <p className="flex gap-2 rounded-[10px] bg-creaw-canvas px-3.5 py-2.5 text-[12.5px] text-creaw-body sm:col-span-2">
          The code and module can&apos;t be changed once the permission is created; its name and
          description can. A new permission grants nothing until you add it to a role.
        </p>
        <div>
          <Button type="button" variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : "Create permission"}
          </Button>
        </div>
      </form>
    </ActionDialog>
  );
}

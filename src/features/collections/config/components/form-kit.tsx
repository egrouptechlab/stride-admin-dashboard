"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { LucideIcon } from "lucide-react";
import { ActionDialog } from "@/components/ui/action-dialog";
import { Button } from "@/components/ui/button";
import { fieldProps } from "@/components/ui/field-error";
import { FormField } from "@/components/ui/form-field";
import { StatusBadge } from "@/components/ui/status-badge";
import { useActionSubmit } from "@/components/ui/use-action-submit";
import type { ActionResult } from "@/lib/api/action-result";
import { statusLook, type StatusLooks } from "@/lib/status";
import { ON_OFF_LOOKS, ON_OFF_STATUSES } from "../model";

/*
 * The configuration screens' forms: one dialog per create or edit, its fields read from the form
 * on submit, the action's message and field errors shown in place, and the page refreshed after.
 */

export type Errors = Record<string, string>;

/** A form's text value, trimmed; "" when absent. */
export const textOf = (form: FormData, name: string) => String(form.get(name) ?? "").trim();
/** A select's numeric value, or 0 when nothing is chosen (the action then says "Choose …"). */
export const idOf = (form: FormData, name: string) => Number(form.get(name) || 0);
export const checked = (form: FormData, name: string) => form.get(name) === "on";

/**
 * A create or edit dialog. `children` draws the fields from the current errors; `submit` turns the
 * form into the action call. The body mounts only while open, so each open starts clean.
 */
export function FormDialog({
  open,
  onClose,
  onDone,
  title,
  description,
  icon,
  submitLabel,
  successMessage,
  size,
  submit,
  children,
}: {
  open: boolean;
  onClose: () => void;
  onDone: (message: string) => void;
  title: string;
  description: ReactNode;
  icon?: LucideIcon;
  submitLabel: string;
  successMessage: string;
  size?: "default" | "wide";
  submit: (form: FormData) => Promise<ActionResult>;
  children: (errors: Errors) => ReactNode;
}) {
  return (
    <ActionDialog
      open={open}
      onClose={onClose}
      title={title}
      description={description}
      icon={icon}
      size={size}
    >
      {open && (
        <DialogForm
          onClose={onClose}
          onDone={onDone}
          submitLabel={submitLabel}
          successMessage={successMessage}
          submit={submit}
        >
          {children}
        </DialogForm>
      )}
    </ActionDialog>
  );
}

function DialogForm({
  onClose,
  onDone,
  submitLabel,
  successMessage,
  submit,
  children,
}: {
  onClose: () => void;
  onDone: (message: string) => void;
  submitLabel: string;
  successMessage: string;
  submit: (form: FormData) => Promise<ActionResult>;
  children: (errors: Errors) => ReactNode;
}) {
  const router = useRouter();
  const state = useActionSubmit(onDone, { onStale: router.refresh });
  const form = useRef<HTMLFormElement>(null);
  // After a rejected save, take the user to the first field the service refused.
  useEffect(() => {
    if (!state.busy && Object.keys(state.fieldErrors).length)
      form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  }, [state.busy, state.fieldErrors]);
  return (
    <form
      ref={form}
      className="grid gap-4 sm:grid-cols-2"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void state.run(submit(new FormData(event.currentTarget)), successMessage);
      }}
    >
      {state.error && (
        <p role="alert" className="text-body text-psp-danger sm:col-span-2">
          {state.error}
        </p>
      )}
      <fieldset disabled={state.busy} className="contents">
        {children(state.fieldErrors)}
      </fieldset>
      <div className="sm:col-span-2">
        <Button type="button" variant="outline" onClick={onClose} disabled={state.busy}>
          Cancel
        </Button>
        <Button type="submit" disabled={state.busy}>
          {state.busy ? "Saving…" : submitLabel}
        </Button>
      </div>
    </form>
  );
}

/** A text input in a {@link FormDialog}. */
export function TextField({
  label,
  name,
  errors,
  defaultValue,
  required,
  hint,
  wide,
  mono,
  inputMode,
  maxLength,
  placeholder,
  type = "text",
}: {
  label: string;
  name: string;
  errors: Errors;
  defaultValue?: string | number | null;
  required?: boolean;
  hint?: string;
  /** Span both columns. */
  wide?: boolean;
  /** Codes and identifiers: monospace, capitals. */
  mono?: boolean;
  inputMode?: "numeric" | "decimal" | "url" | "email";
  maxLength?: number;
  placeholder?: string;
  type?: "text" | "url" | "datetime-local" | "number";
}) {
  const props = fieldProps(errors, name, Boolean(hint));
  return (
    <FormField
      label={label}
      name={name}
      errors={errors}
      required={required}
      hint={hint}
      className={wide ? "sm:col-span-2" : undefined}
    >
      <input
        {...props}
        type={type}
        defaultValue={defaultValue ?? ""}
        required={required}
        inputMode={inputMode}
        maxLength={maxLength}
        placeholder={placeholder}
        autoComplete="off"
        className={mono ? `${props.className} font-mono uppercase` : props.className}
      />
    </FormField>
  );
}

/** A select in a {@link FormDialog}; the empty first option means nothing chosen yet. */
export function SelectField({
  label,
  name,
  errors,
  options,
  defaultValue,
  required,
  hint,
  wide,
  placeholder = "Choose…",
}: {
  label: string;
  name: string;
  errors: Errors;
  options: readonly { value: string | number; label: string }[];
  defaultValue?: string | number | null;
  required?: boolean;
  hint?: string;
  wide?: boolean;
  placeholder?: string;
}) {
  return (
    <FormField
      label={label}
      name={name}
      errors={errors}
      required={required}
      hint={hint}
      className={wide ? "sm:col-span-2" : undefined}
    >
      <select
        {...fieldProps(errors, name, Boolean(hint))}
        defaultValue={defaultValue ?? ""}
        required={required}
      >
        <option value="">{placeholder}</option>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </FormField>
  );
}

/** A checkbox with its label beside it. */
export function CheckboxField({
  label,
  name,
  defaultChecked,
  hint,
}: {
  label: string;
  name: string;
  defaultChecked?: boolean;
  hint?: string;
}) {
  return (
    <label className="flex min-h-11 cursor-pointer items-start gap-2.5 py-1.5 sm:col-span-2">
      <input
        type="checkbox"
        name={name}
        defaultChecked={defaultChecked}
        className="mt-0.5 size-4 shrink-0 accent-primary"
      />
      <span className="flex flex-col">
        <span className="text-body font-medium text-psp-ink">{label}</span>
        {hint && <span className="text-note text-psp-muted">{hint}</span>}
      </span>
    </label>
  );
}

/**
 * Status and its note. The service stores any text as a status, so only the two it acts on are
 * offered; a record in another status must be set to one of them on save.
 */
export function StatusFields({
  errors,
  status,
  note,
  withNote = true,
}: {
  errors: Errors;
  status: string;
  note?: string | null;
  withNote?: boolean;
}) {
  const known = (ON_OFF_STATUSES as readonly string[]).includes(status);
  return (
    <>
      <SelectField
        label="Status"
        name="status"
        errors={errors}
        required
        defaultValue={known ? status : ""}
        options={ON_OFF_STATUSES.map((value) => ({ value, label: ON_OFF_LOOKS[value].label }))}
        hint={known ? "Only Active takes part in payments" : `Now ${status}: choose one to save`}
      />
      {withNote && (
        <TextField
          label="Status note"
          name="statusDescription"
          errors={errors}
          defaultValue={note}
          maxLength={255}
          hint="Why it's in this status (optional)"
        />
      )}
    </>
  );
}

export function Status({ value, looks = ON_OFF_LOOKS }: { value: string; looks?: StatusLooks }) {
  const look = statusLook(looks, value);
  return <StatusBadge tone={look.tone}>{look.label}</StatusBadge>;
}

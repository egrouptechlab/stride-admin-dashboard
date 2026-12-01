import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { FieldError, fieldId, hintId } from "./field-error";

/**
 * One labelled control in a dialog form: a small label (with a red asterisk when the field
 * is required), the control, then a hint, or the field's error when the action rejected it.
 * Give the control `fieldProps(errors, name)` so its id, border and `aria-*` match.
 */
export function FormField({
  label,
  name,
  errors,
  required = false,
  hint,
  className,
  children,
}: {
  label: string;
  name: string;
  errors: Record<string, string>;
  required?: boolean;
  /** A short line under the control, e.g. what format is expected. */
  hint?: ReactNode;
  /** Layout classes, e.g. `sm:col-span-2` to span a two-column form. */
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("flex flex-col", className)}>
      <label htmlFor={fieldId(name)} className="flex">
        {/* Text styles sit on this span: dialog CSS styles the label element itself. */}
        {/* The asterisk is drawn by CSS, so it stays out of the field's accessible name. */}
        <span
          className={cn(
            "text-note font-medium text-psp-ink-soft",
            required && "before:mr-0.5 before:text-psp-danger before:content-['*']"
          )}
        >
          {label}
        </span>
      </label>
      {children}
      {/* The hint stays under an error: the expected format matters most when it was missed. */}
      {hint && (
        <span id={hintId(name)} className="mt-1 text-caption text-psp-faint">
          {hint}
        </span>
      )}
      <FieldError errors={errors} name={name} />
    </div>
  );
}

import { cn } from "@/lib/utils";
import { fieldClass } from "./form-styles";

/** The id {@link fieldProps} gives a control, which its {@link FormField} label points at. */
export const fieldId = (name: string) => `field-${name}`;

/** The id of a field's hint, which the control's `aria-describedby` points at. */
export const hintId = (name: string) => `${name}-hint`;

/**
 * Props for a form control whose field may carry an error: its name and id, the field class
 * (red when in error), `aria-invalid` and a link to the message rendered by {@link FieldError}.
 */
export function fieldProps(errors: Record<string, string>, name: string, hasHint = false) {
  const message = errors[name];
  return {
    name,
    id: fieldId(name),
    "aria-invalid": message ? true : undefined,
    // The hint (when the field has one) and the error describe the control.
    "aria-describedby":
      [hasHint ? hintId(name) : null, message ? `${name}-error` : null].filter(Boolean).join(" ") ||
      undefined,
    className: cn(fieldClass, message && "border-psp-danger focus-visible:border-psp-danger"),
  };
}

/** The message under a field, when the action rejected that field. */
export function FieldError({ errors, name }: { errors: Record<string, string>; name: string }) {
  const message = errors[name];
  if (!message) return null;
  return (
    <span id={`${name}-error`} className="mt-1 block text-note font-normal text-psp-danger">
      {message}
    </span>
  );
}

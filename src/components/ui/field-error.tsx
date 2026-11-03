import { cn } from "@/lib/utils";
import { fieldClass } from "./form-styles";

/** The id {@link fieldProps} gives a control, which its {@link FormField} label points at. */
export const fieldId = (name: string) => `field-${name}`;

/**
 * Props for a form control whose field may carry an error: its name and id, the field class
 * (red when in error), `aria-invalid` and a link to the message rendered by {@link FieldError}.
 */
export function fieldProps(errors: Record<string, string>, name: string) {
  const message = errors[name];
  return {
    name,
    id: fieldId(name),
    "aria-invalid": message ? true : undefined,
    "aria-describedby": message ? `${name}-error` : undefined,
    className: cn(fieldClass, message && "border-creaw-danger focus-visible:border-creaw-danger"),
  };
}

/** The message under a field, when the action rejected that field. */
export function FieldError({ errors, name }: { errors: Record<string, string>; name: string }) {
  const message = errors[name];
  if (!message) return null;
  return (
    <span id={`${name}-error`} className="mt-1 block text-[12.5px] font-normal text-creaw-danger">
      {message}
    </span>
  );
}

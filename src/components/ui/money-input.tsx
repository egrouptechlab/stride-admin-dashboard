"use client";
import { parseWholeAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { FieldError, fieldId } from "./field-error";

/**
 * A whole-number money field: the currency code as a prefix, a numeric keyboard on phones, and the
 * typed text kept as is so nothing is silently rounded. On blur a valid amount is regrouped
 * (`12500` → `12,500`). The action reads the value with `parseWholeAmount`, which refuses
 * fractions; its error shows under the field like any other (`errors[name]`).
 */
export function MoneyInput({
  label,
  name,
  currency,
  value,
  onChange,
  errors = {},
  hint,
  required,
  disabled,
}: {
  label: string;
  name: string;
  currency: string;
  value: string;
  onChange: (value: string) => void;
  errors?: Record<string, string>;
  /** Limits from the service, e.g. "Between KES 10 and KES 150,000". */
  hint?: string;
  required?: boolean;
  disabled?: boolean;
}) {
  const id = fieldId(name);
  const hintId = `${name}-hint`;
  const error = errors[name];
  return (
    <div>
      <label htmlFor={id} className="text-[13.5px] font-semibold text-psp-ink-soft">
        {label}
        {required && <span className="text-psp-danger"> *</span>}
      </label>
      <div
        className={cn(
          "mt-1.5 flex min-h-11 items-center rounded-[10px] border bg-white focus-within:border-primary",
          error ? "border-psp-danger" : "border-psp-line-strong",
          disabled && "opacity-60"
        )}
      >
        <span className="border-r border-psp-line px-3 text-[13.5px] font-semibold text-psp-body">
          {currency}
        </span>
        <input
          id={id}
          name={name}
          inputMode="numeric"
          autoComplete="off"
          value={value}
          disabled={disabled}
          required={required}
          aria-invalid={error ? true : undefined}
          aria-describedby={
            [hint && hintId, error && `${name}-error`].filter(Boolean).join(" ") || undefined
          }
          onChange={(event) => onChange(event.target.value)}
          onBlur={() => {
            const amount = parseWholeAmount(value);
            if (amount !== null) onChange(BigInt(amount).toLocaleString("en-US"));
          }}
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-[14.5px] tabular-nums text-psp-ink outline-none"
        />
      </div>
      {hint && (
        <p id={hintId} className="mt-1 text-[12.5px] text-psp-muted">
          {hint}
        </p>
      )}
      <FieldError errors={errors} name={name} />
    </div>
  );
}

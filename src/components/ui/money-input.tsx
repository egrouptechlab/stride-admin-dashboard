"use client";
import { parseCentsAmount, parseWholeAmount } from "@/lib/money";
import { cn } from "@/lib/utils";
import { FieldError, fieldId } from "./field-error";

/**
 * A whole-number money field: the currency code as a prefix, a numeric keyboard on phones, and the
 * typed text kept as is so nothing is silently rounded. On blur a valid amount is regrouped
 * (`12500` → `12,500`). The action reads the value with `parseWholeAmount`, which refuses
 * fractions; its error shows under the field like any other (`errors[name]`). With `cents` the
 * field also takes up to two decimals, read with `parseCentsAmount`.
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
  cents = false,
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
  /** Accepts cents, for money that can already hold them. */
  cents?: boolean;
}) {
  const id = fieldId(name);
  const hintId = `${name}-hint`;
  const error = errors[name];
  return (
    <div>
      <label htmlFor={id} className="text-body font-semibold text-psp-ink-soft">
        {label}
        {required && <span className="text-psp-danger"> *</span>}
      </label>
      <div
        className={cn(
          "mt-1.5 flex min-h-11 items-center rounded-[10px] border bg-white focus-within:border-primary",
          error ? "border-psp-danger" : "border-psp-field-line",
          disabled && "opacity-60"
        )}
      >
        <span className="border-r border-psp-line px-3 text-body font-semibold text-psp-body">
          {currency}
        </span>
        <input
          id={id}
          name={name}
          inputMode={cents ? "decimal" : "numeric"}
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
            const amount = cents ? parseCentsAmount(value) : parseWholeAmount(value);
            if (amount === null) return;
            const [whole, fraction] = amount.split(".");
            onChange(BigInt(whole).toLocaleString("en-US") + (fraction ? `.${fraction}` : ""));
          }}
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-body tabular-nums text-psp-ink outline-none"
        />
      </div>
      {hint && (
        <p id={hintId} className="mt-1 text-note text-psp-muted">
          {hint}
        </p>
      )}
      <FieldError errors={errors} name={name} />
    </div>
  );
}

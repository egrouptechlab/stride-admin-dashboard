"use client";

import {
  useCallback,
  useEffect,
  useId,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { ArrowLeft, CircleAlert, ClockAlert, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

// Building blocks shared by the sign-in, verification and password-reset views.

/** When the request never got an answer: what happened and what to do, not "an error occurred". */
export const CONNECTION_ERROR = "Couldn't reach Stride Pay. Check your connection and try again.";

/** A view's title block, with an optional icon tile above it. */
export function AuthHeading({
  title,
  icon: Icon,
  tone = "brand",
  children,
}: {
  title: string;
  icon?: LucideIcon;
  tone?: "brand" | "success";
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-1">
      {Icon && (
        <span
          className={cn(
            "mb-3 grid size-12 place-items-center rounded-xl",
            tone === "success"
              ? "bg-psp-success-soft text-psp-success"
              : "bg-psp-sidebar text-psp-login-navy"
          )}
        >
          <Icon size={24} aria-hidden />
        </span>
      )}
      {/* Focused when its step opens (login-form), so keyboard and screen-reader users start at
          the top of the new step; it is not a control, so it takes no focus ring. */}
      <h1
        tabIndex={-1}
        className="font-heading text-figure leading-tight font-semibold tracking-tight outline-none"
      >
        {title}
      </h1>
      <p className="text-body leading-normal text-psp-muted">{children}</p>
    </div>
  );
}

export function BackToSignIn({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-1.5 self-start rounded-md text-note font-semibold text-psp-body hover:text-psp-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link"
    >
      <ArrowLeft size={16} aria-hidden />
      Back to sign in
    </button>
  );
}

/** The banner above a form. `warn` is for a locked account; everything else is `crit`. */
export function AuthAlert({
  tone = "crit",
  children,
}: {
  tone?: "crit" | "warn";
  children: ReactNode;
}) {
  const Icon = tone === "warn" ? ClockAlert : CircleAlert;
  return (
    <div
      role="alert"
      className={cn(
        "flex items-start gap-2 rounded-[10px] border px-3 py-2.5 text-note leading-normal",
        tone === "warn"
          ? "border-psp-warning-line bg-psp-warning-soft text-psp-warning"
          : "border-psp-danger-line bg-psp-danger-soft text-psp-danger"
      )}
    >
      <Icon size={18} className="shrink-0" aria-hidden />
      <span className="flex-1">{children}</span>
    </div>
  );
}

interface AuthFieldProps extends Omit<ComponentProps<"input">, "className" | "id"> {
  label: string;
  icon: LucideIcon;
  invalid?: boolean;
  /** Sits beside the label, e.g. the "Forgot password?" link. */
  labelAside?: ReactNode;
  /** Sits inside the box after the input, e.g. the show-password toggle. */
  trailing?: ReactNode;
  /** This field's error, shown under the box and linked to the input so it is read with it. */
  error?: string;
  /** Hints shown under the box. */
  children?: ReactNode;
}

/** A labelled text input in the design's bordered box with a leading icon. */
export function AuthField({
  label,
  icon: Icon,
  invalid,
  labelAside,
  trailing,
  error,
  children,
  ...input
}: AuthFieldProps) {
  const id = useId();
  const errorId = `${id}-error`;
  const flagged = invalid || !!error;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-note font-medium text-psp-ink-soft">
          {label}
        </label>
        {labelAside}
      </div>
      <div
        className={cn(
          "flex h-11 items-center gap-2 rounded-[10px] border bg-white pl-3 transition-shadow focus-within:border-psp-login-link focus-within:ring-3 focus-within:ring-psp-login-link/15",
          trailing ? "pr-1.5" : "pr-3.5",
          flagged ? "border-psp-danger-line" : "border-psp-line-strong"
        )}
      >
        <Icon size={18} className="shrink-0 text-psp-faint" aria-hidden />
        <input
          id={id}
          aria-invalid={flagged || undefined}
          aria-describedby={error ? errorId : undefined}
          className="min-w-0 flex-1 bg-transparent text-title text-psp-ink outline-none placeholder:text-psp-faint"
          {...input}
        />
        {trailing}
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
      {children}
    </div>
  );
}

export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span id={id} role="alert" className="text-note text-psp-danger">
      {children}
    </span>
  );
}

/** The full-width primary button; shows a spinner while `loading` and greys out when disabled. */
export function SubmitButton({
  loading = false,
  disabled = false,
  busyLabel = "Please wait",
  children,
}: {
  loading?: boolean;
  disabled?: boolean;
  /** Read out to screen readers while `loading`; the spinner alone is visual only. */
  busyLabel?: string;
  children: ReactNode;
}) {
  return (
    <>
      {/* Always present, so the change to "busy" is announced. Absolutely placed (sr-only), so it
          takes no room in the form's gap. */}
      <span role="status" className="sr-only">
        {loading ? busyLabel : ""}
      </span>
      <button
        type="submit"
        disabled={disabled || loading}
        className={cn(
          "flex h-11 w-full items-center justify-center gap-2 rounded-[10px] text-body font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link",
          loading
            ? "cursor-wait bg-psp-login-navy text-white"
            : disabled
              ? "cursor-not-allowed bg-psp-neutral-soft text-psp-muted"
              : "bg-psp-login-navy text-white hover:bg-psp-login-navy-strong"
        )}
      >
        {loading && (
          <span
            className="h-[18px] w-[18px] animate-spin rounded-full border-[2.5px] border-white/35 border-t-white"
            aria-hidden
          />
        )}
        {children}
      </button>
    </>
  );
}

/** The "Resend code" / "Resend link" text button, held back while a cooldown runs. */
export function ResendButton({
  label,
  cooldown,
  onClick,
}: {
  label: string;
  cooldown: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={cooldown ? undefined : onClick}
      aria-disabled={cooldown > 0}
      className={cn(
        "rounded-md text-note font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link",
        cooldown ? "text-psp-faint" : "text-psp-login-link hover:underline"
      )}
    >
      {cooldown ? `Resend in ${cooldown}s` : label}
    </button>
  );
}

/** Counts down once a second from `seconds`, starting immediately. Returns the time left and a restart. */
export function useCooldown(seconds = 30): [number, () => void] {
  const [remaining, setRemaining] = useState(seconds);
  useEffect(() => {
    if (remaining <= 0) return;
    const timer = setTimeout(() => setRemaining((value) => value - 1), 1000);
    return () => clearTimeout(timer);
  }, [remaining]);
  const restart = useCallback(() => setRemaining(seconds), [seconds]);
  return [remaining, restart];
}

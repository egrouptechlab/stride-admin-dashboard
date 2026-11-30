"use client";

import { useState } from "react";
import {
  Circle,
  CircleCheck,
  CircleCheckBig,
  Eye,
  EyeOff,
  LockKeyhole,
  RotateCcwKey,
} from "lucide-react";
import { confirmPasswordResetAction } from "@/lib/auth/password-actions";
import { PASSWORD_RULES, passwordScore } from "@/lib/auth/password-rules";
import { cn } from "@/lib/utils";
import {
  AuthAlert,
  AuthField,
  AuthHeading,
  CONNECTION_ERROR,
  FieldError,
  SubmitButton,
} from "../auth-ui";

// Indexed by how many of the four rules the password meets.
const STRENGTH = [
  { label: "Too weak", bar: "bg-psp-line", text: "text-psp-faint" },
  { label: "Weak", bar: "bg-psp-danger", text: "text-psp-danger" },
  { label: "Fair", bar: "bg-psp-warning", text: "text-psp-warning" },
  { label: "Good", bar: "bg-psp-success-line", text: "text-psp-success" },
  { label: "Strong", bar: "bg-psp-success", text: "text-psp-success" },
];

interface ResetViewProps {
  email: string;
  code: string;
  onDone: () => void;
  onRequestNewCode: () => void;
}

/** Sets a new password after the reset code has been verified. */
export function ResetView({ email, code, onDone, onRequestNewCode }: ResetViewProps) {
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const score = passwordScore(password);
  const strength = STRENGTH[score];
  const mismatch = !!confirmation && confirmation !== password;
  const ready = score === PASSWORD_RULES.length && confirmation === password;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || loading) return;
    setError("");
    setLoading(true);
    try {
      const result = await confirmPasswordResetAction(email, code, password);
      if (result.success) return onDone();
      setError(result.error ?? "Couldn't update your password. Try again in a moment.");
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeading title="Choose a new password" icon={LockKeyhole}>
        For {email}
      </AuthHeading>
      {error && (
        <AuthAlert>
          {error}{" "}
          <button type="button" onClick={onRequestNewCode} className="font-semibold underline">
            Request a new code
          </button>
        </AuthAlert>
      )}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <AuthField
          label="New password"
          icon={LockKeyhole}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          placeholder="At least 10 characters"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={loading}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="grid size-10 place-items-center rounded-lg text-psp-body hover:bg-psp-canvas"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          }
        >
          <div className="mt-1 grid grid-cols-4 gap-1.5" aria-hidden>
            {PASSWORD_RULES.map((rule, index) => (
              <span
                key={rule.label}
                className={cn(
                  "h-[5px] rounded-[3px]",
                  index < score ? strength.bar : "bg-psp-line"
                )}
              />
            ))}
          </div>
          <span
            role="status"
            className={cn("text-note font-semibold", password ? strength.text : "text-psp-faint")}
          >
            {password ? strength.label : "Password strength"}
          </span>
        </AuthField>
        <ul className="grid grid-cols-2 gap-x-3.5 gap-y-2">
          {PASSWORD_RULES.map((rule) => {
            const met = rule.test(password);
            const Icon = met ? CircleCheck : Circle;
            return (
              <li
                key={rule.label}
                className={cn(
                  "flex items-center gap-1.5 text-note",
                  met ? "text-psp-success" : "text-psp-faint"
                )}
              >
                <Icon size={15} className="shrink-0" aria-hidden />
                {rule.label}
              </li>
            );
          })}
        </ul>
        <AuthField
          label="Confirm new password"
          icon={RotateCcwKey}
          type={showPassword ? "text" : "password"}
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          invalid={mismatch}
          disabled={loading}
        >
          {mismatch && <FieldError>Passwords don&apos;t match yet.</FieldError>}
        </AuthField>
        <SubmitButton loading={loading} disabled={!ready}>
          Update password
        </SubmitButton>
      </form>
    </>
  );
}

/** Confirms the change and sends the user back to sign in with the new password. */
export function ResetDoneView({ onContinue }: { onContinue: () => void }) {
  return (
    <>
      <AuthHeading title="Password updated" icon={CircleCheckBig} tone="success">
        You&apos;ve been signed out of all other devices. Sign in with your new password to
        continue.
      </AuthHeading>
      <button
        type="button"
        onClick={onContinue}
        className="h-11 rounded-[10px] bg-psp-login-navy text-body font-semibold text-white hover:bg-psp-login-navy-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link"
      >
        Continue to sign in
      </button>
    </>
  );
}

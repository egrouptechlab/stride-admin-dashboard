"use client";

import { useState } from "react";
import { ArrowBigUp, Eye, EyeOff } from "lucide-react";
import { loginAction, type OtpChannels } from "@/lib/auth/actions";
import { AuthAlert, AuthField, AuthHeading, CONNECTION_ERROR, SubmitButton } from "../auth-ui";

interface SignInError {
  message: string;
  tone?: "crit" | "warn";
  field?: "email" | "password";
}

interface SignInViewProps {
  email: string;
  onEmailChange: (value: string) => void;
  /** Mock mode only: the demo password, so the form is ready to submit. */
  initialPassword?: string;
  /** Carried in from another step, e.g. an expired verification code. */
  notice?: string;
  onChallenge: (channels: OtpChannels) => void;
  onForgot: () => void;
}

/** Step one: email or username and password. Success hands over to the verification step. */
export function SignInView({
  email,
  onEmailChange,
  initialPassword = "",
  notice,
  onChallenge,
  onForgot,
}: SignInViewProps) {
  const [password, setPassword] = useState(initialPassword);
  // Off by default: staying signed in for 12 hours is a choice, not a given, on shared computers.
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [error, setError] = useState<SignInError | null>(notice ? { message: notice } : null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    if (!email.trim())
      return setError({ message: "Enter your email or username.", field: "email" });
    if (!password) return setError({ message: "Enter your password.", field: "password" });
    setError(null);
    setLoading(true);
    try {
      const result = await loginAction(email, password, remember);
      if (result.success && result.challenge) {
        setPassword("");
        onChallenge(result.challenge);
        return;
      }
      setError({
        message:
          result.error ?? "We couldn't sign you in. Check your email and password and try again.",
        tone: result.locked ? "warn" : "crit",
      });
    } catch {
      setError({ message: CONNECTION_ERROR });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeading title="Sign in">
        Use your Stride Pay work account to run collections, payouts and the books.
      </AuthHeading>
      {/* Errors about the whole attempt sit above the form; a missing field's error sits under it. */}
      {error && !error.field && <AuthAlert tone={error.tone}>{error.message}</AuthAlert>}
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        <AuthField
          label="Work email or username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          value={email}
          onChange={(event) => {
            onEmailChange(event.target.value);
            setError(null);
          }}
          error={error?.field === "email" ? error.message : undefined}
          disabled={loading}
        />
        <AuthField
          label="Password"
          type={showPassword ? "text" : "password"}
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setError(null);
          }}
          onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          onBlur={() => setCapsLock(false)}
          error={error?.field === "password" ? error.message : undefined}
          disabled={loading}
          trailing={
            <button
              type="button"
              onClick={() => setShowPassword((shown) => !shown)}
              aria-label={showPassword ? "Hide password" : "Show password"}
              className="grid size-10 place-items-center rounded-lg text-psp-body hover:bg-psp-canvas focus-visible:outline-2 focus-visible:outline-psp-login-link"
            >
              {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
            </button>
          }
        >
          {capsLock && (
            <span role="status" className="flex items-center gap-1.5 text-note text-psp-warning">
              <ArrowBigUp size={16} aria-hidden />
              Caps Lock is on
            </span>
          )}
        </AuthField>
        <div className="-my-2 flex flex-wrap items-center justify-between gap-x-2">
          <label className="flex min-h-11 cursor-pointer items-center gap-2 text-note text-psp-ink-soft">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => setRemember(event.target.checked)}
              className="size-4 accent-psp-login-navy"
            />
            Keep me signed in for 12 hours
          </label>
          <button
            type="button"
            onClick={onForgot}
            className="-mr-2 inline-flex min-h-11 items-center rounded-md px-2 text-note font-semibold text-psp-login-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link"
          >
            Forgot password?
          </button>
        </div>
        {/* The password only opens the code step, so the button says so; the code step signs in. */}
        <SubmitButton loading={loading} busyLabel="Checking your details">
          {loading ? "Checking…" : "Continue"}
        </SubmitButton>
      </form>
      {/* Staff accounts are made by an administrator; there is no sign-up. */}
      <p className="text-center text-body text-psp-muted">
        No account yet?{" "}
        <span className="font-semibold text-psp-ink-soft">Ask your system administrator.</span>
      </p>
    </>
  );
}

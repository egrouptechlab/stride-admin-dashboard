"use client";

import { useState } from "react";
import { KeyRound, Mail, MailCheck, Smartphone } from "lucide-react";
import {
  requestPasswordResetAction,
  verifyPasswordResetAction,
  type PasswordResetRequestResult,
} from "@/lib/auth/password-actions";
import {
  AuthField,
  AuthHeading,
  BackToSignIn,
  FieldError,
  ResendButton,
  SubmitButton,
  useCooldown,
} from "../auth-ui";

interface ForgotViewProps {
  email: string;
  onEmailChange: (value: string) => void;
  onSent: (maskedPhone: string, expiresAt: string) => void;
  onBack: () => void;
  /** The account must change its password before using the portal (spec X-01). */
  required?: boolean;
}

/** Requests a password-reset code using the account email. */
export function ForgotView({
  email,
  onEmailChange,
  onSent,
  onBack,
  required = false,
}: ForgotViewProps) {
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const result = await requestPasswordResetAction(email);
      if (result.success && result.maskedPhone && result.expiresAt)
        return onSent(result.maskedPhone, result.expiresAt);
      setError(result.error ?? "Could not request a verification code. Please try again.");
    } catch {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <BackToSignIn onClick={onBack} />
      <AuthHeading title={required ? "Set a new password" : "Reset your password"} icon={KeyRound}>
        {required
          ? "Your administrator asked you to set a new password before you continue. Enter your work email and we'll send a verification code to your registered phone."
          : "Enter your work email and we'll send a verification code to your registered phone."}
      </AuthHeading>
      <form onSubmit={handleSubmit} className="flex flex-col gap-[18px]" noValidate>
        <AuthField
          label="Work email"
          icon={Mail}
          type="email"
          autoComplete="email"
          placeholder="name@onwards.example"
          value={email}
          onChange={(event) => {
            onEmailChange(event.target.value);
            setError("");
          }}
          invalid={!!error}
          disabled={loading}
        >
          {error && <FieldError>{error}</FieldError>}
        </AuthField>
        <SubmitButton loading={loading}>Send verification code</SubmitButton>
      </form>
    </>
  );
}

interface SentViewProps {
  email: string;
  maskedPhone: string;
  expiresAt: string;
  onResent: (result: PasswordResetRequestResult) => void;
  onVerified: (code: string) => void;
  onBack: () => void;
}

/** Verifies the password-reset OTP and supports requesting a replacement code. */
export function SentView({
  email,
  maskedPhone,
  expiresAt,
  onResent,
  onVerified,
  onBack,
}: SentViewProps) {
  const [cooldown, restartCooldown] = useCooldown();
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleVerify(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    setLoading(true);
    setError("");
    try {
      const result = await verifyPasswordResetAction(email, code);
      if (result.success) return onVerified(code);
      setError(result.error ?? "That code could not be verified. Check it and try again.");
    } catch {
      setError("An unexpected error occurred. Please try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    restartCooldown();
    setError("");
    try {
      const result = await requestPasswordResetAction(email);
      if (result.success && result.maskedPhone && result.expiresAt) {
        setCode("");
        return onResent(result);
      }
      setError(result.error ?? "Could not resend the code. Please try again.");
    } catch {
      setError("An unexpected error occurred. Please try again.");
    }
  }

  return (
    <>
      <AuthHeading title="Check your phone" icon={MailCheck} tone="success">
        If <b className="text-psp-ink">{email}</b> matches a CREAW account, a verification code was
        sent to {maskedPhone}. The code expires at{" "}
        {new Date(expiresAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.
      </AuthHeading>
      <form onSubmit={handleVerify} className="flex flex-col gap-[18px]" noValidate>
        <AuthField
          label="Six-digit verification code"
          icon={Smartphone}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="••••••"
          value={code}
          onChange={(event) => {
            setCode(event.target.value.replace(/\D/g, "").slice(0, 6));
            setError("");
          }}
          invalid={!!error}
          disabled={loading}
        >
          {error && <FieldError>{error}</FieldError>}
        </AuthField>
        <SubmitButton loading={loading} disabled={code.length !== 6}>
          Verify code
        </SubmitButton>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-sm text-psp-faint">
        <span>Didn&apos;t get it?</span>
        <ResendButton label="Resend code" cooldown={cooldown} onClick={handleResend} />
      </div>
      <button
        type="button"
        onClick={onBack}
        className="h-[46px] rounded-[10px] border border-psp-line-strong bg-white text-[15px] font-semibold text-psp-ink-soft hover:bg-psp-brand-soft"
      >
        Back to sign in
      </button>
    </>
  );
}

"use client";

import { useState } from "react";
import { CircleCheck, Mail, MessageSquareText, ShieldCheck, type LucideIcon } from "lucide-react";
import {
  resendOtpAction,
  verifyOtpAction,
  type OtpChannels,
  type VerifyOtpActionResult,
} from "@/lib/auth/actions";
import { cn } from "@/lib/utils";
import {
  AuthHeading,
  BackToSignIn,
  FieldError,
  ResendButton,
  SubmitButton,
  CONNECTION_ERROR,
  useCooldown,
} from "../auth-ui";

const CODE_LENGTH = 6;

interface OtpViewProps {
  channels: OtpChannels;
  onVerified: (user: VerifyOtpActionResult["user"], passwordChangeRequired: boolean) => void;
  /** The challenge is gone; the user has to start again from the password step. */
  onExpired: (message: string) => void;
  onBack: () => void;
}

/** Step two: the 6-digit code sent to the contacts on the user's account. */
export function OtpView({ channels, onVerified, onExpired, onBack }: OtpViewProps) {
  const [code, setCode] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [cooldown, restartCooldown] = useCooldown();
  const complete = code.length === CODE_LENGTH;

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!complete || loading) return;
    setLoading(true);
    try {
      const result = await verifyOtpAction(code);
      if (result.success) return onVerified(result.user, Boolean(result.passwordChangeRequired));
      const message =
        result.error ?? "That code isn't right. Check the latest code we sent and try again.";
      if (result.expired) return onExpired(message);
      setCode("");
      setError(message);
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  }

  async function handleResend() {
    restartCooldown();
    setError("");
    try {
      const result = await resendOtpAction();
      if (result.success) return;
      const message = result.error ?? "Couldn't send a new code. Try again in a moment.";
      if (result.expired) return onExpired(message);
      setError(message);
    } catch {
      setError(CONNECTION_ERROR);
    }
  }

  return (
    <>
      <BackToSignIn onClick={onBack} />
      {/* A shield, not a phone: the code may come by SMS, email or both. */}
      <AuthHeading title="Verify it's you" icon={ShieldCheck}>
        Enter the 6-digit code we sent you.
      </AuthHeading>
      <div className="flex flex-col gap-2">
        {channels.maskedPhone && (
          <Channel icon={MessageSquareText} via="SMS to" contact={channels.maskedPhone} />
        )}
        {channels.maskedEmail && (
          <Channel icon={Mail} via="Email to" contact={channels.maskedEmail} />
        )}
      </div>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
        {/* One real input lies invisibly over six boxes that mirror what was typed. */}
        <label className="group relative grid cursor-text grid-cols-6 gap-2.5">
          {Array.from({ length: CODE_LENGTH }, (_, index) => (
            <span
              key={index}
              aria-hidden
              className={cn(
                "grid h-14 place-items-center rounded-xl border font-heading text-figure font-semibold",
                index === code.length
                  ? "border-psp-login-link bg-white ring-3 ring-psp-login-link/15"
                  : code[index]
                    ? "border-psp-field-line bg-psp-surface"
                    : "border-psp-field-line bg-white"
              )}
            >
              {code[index] ?? ""}
            </span>
          ))}
          <input
            value={code}
            onChange={(event) => {
              setCode(event.target.value.replace(/\D/g, "").slice(0, CODE_LENGTH));
              setError("");
            }}
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            disabled={loading}
            aria-label="Verification code"
            className="absolute inset-0 border-0 text-title opacity-0"
          />
        </label>
        {error && <FieldError>{error}</FieldError>}
        <SubmitButton loading={loading} disabled={!complete} busyLabel="Checking the code">
          {loading ? "Verifying…" : "Verify and sign in"}
        </SubmitButton>
      </form>
      <div className="flex flex-wrap items-center justify-between gap-2 text-note text-psp-faint">
        <span>Code valid for 10 minutes.</span>
        <ResendButton label="Resend code" cooldown={cooldown} onClick={handleResend} />
      </div>
    </>
  );
}

function Channel({ icon: Icon, via, contact }: { icon: LucideIcon; via: string; contact: string }) {
  return (
    <div className="flex items-center gap-2.5 rounded-[10px] border border-psp-line bg-psp-surface px-3 py-2 text-note text-psp-ink-soft">
      <Icon size={17} className="shrink-0 text-psp-login-navy" aria-hidden />
      <span className="flex-1">
        {via} <b className="text-psp-ink">{contact}</b>
      </span>
      <CircleCheck size={16} className="shrink-0 text-psp-success" aria-hidden />
    </div>
  );
}

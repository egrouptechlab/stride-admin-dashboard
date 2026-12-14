"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowBigUp, Circle, CircleCheck, Eye, EyeOff, LifeBuoy, LockKeyhole } from "lucide-react";
import {
  changeInitialPasswordAction,
  loginAction,
  logoutAction,
  type OtpChannels,
} from "@/lib/auth/actions";
import { IDENTITY_PASSWORD_RULES } from "@/lib/auth/password-rules";
import { cn } from "@/lib/utils";
import { AuthShell } from "./auth-shell";
import {
  AuthAlert,
  AuthField,
  AuthHeading,
  CONNECTION_ERROR,
  FieldError,
  SubmitButton,
} from "./auth-ui";
import { safeRedirectTarget } from "./login-form";
import { IdentityTestLogins } from "./views/identity-test-logins";
import type { TestLogins } from "@/lib/auth/identity-test-logins";
import { ResetDoneView } from "./views/new-password-views";
import { OtpView } from "./views/otp-view";

type Step = "login" | "otp" | "change" | "changed";
interface Problem {
  message: string;
  tone?: "crit" | "warn";
}

/**
 * Sign-in against identity-service. Accounts start with an initial password that identity emails,
 * so the first sign-in goes on to set a new one; until then identity grants nothing and every page
 * sends the user back here (`?change=required`, see requireSession).
 */
export function IdentityLoginForm({ testLogins }: { testLogins?: TestLogins }) {
  const router = useRouter();
  const params = useSearchParams();
  const target = safeRedirectTarget(params.get("redirect"));
  const [step, setStep] = useState<Step>(params.get("change") === "required" ? "change" : "login");
  const [username, setUsername] = useState("");
  // Carried from sign-in to the change step, so the user doesn't type the initial password twice.
  const [initial, setInitial] = useState("");
  const [channels, setChannels] = useState<OtpChannels>({ maskedPhone: null, maskedEmail: null });

  return (
    <AuthShell>
      {step === "login" && (
        <SignInStep
          testLogins={testLogins}
          username={username}
          onUsernameChange={setUsername}
          onSignedIn={(password, sentTo) => {
            setInitial(password);
            setChannels(sentTo);
            setStep("otp");
          }}
        />
      )}
      {step === "otp" && (
        <OtpView
          channels={channels}
          onVerified={(_user, changeRequired) => {
            if (changeRequired) return setStep("change");
            setInitial("");
            router.push(target);
            router.refresh();
          }}
          onExpired={() => {
            setInitial("");
            setStep("login");
          }}
          onBack={() => {
            setInitial("");
            setStep("login");
          }}
        />
      )}
      {step === "change" && (
        <ChangeStep
          initialPassword={initial}
          onChanged={() => {
            setInitial("");
            setStep("changed");
          }}
          onCancel={async () => {
            setInitial("");
            await logoutAction().catch(() => {});
            setStep("login");
          }}
        />
      )}
      {step === "changed" && <ResetDoneView onContinue={() => setStep("login")} />}
    </AuthShell>
  );
}

function PasswordToggle({ shown, onToggle }: { shown: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={shown ? "Hide password" : "Show password"}
      className="grid size-10 place-items-center rounded-lg text-psp-body hover:bg-psp-canvas focus-visible:outline-2 focus-visible:outline-psp-login-link"
    >
      {shown ? <EyeOff size={18} /> : <Eye size={18} />}
    </button>
  );
}

function SignInStep({
  testLogins,
  username,
  onUsernameChange,
  onSignedIn,
}: {
  testLogins?: TestLogins;
  username: string;
  onUsernameChange: (value: string) => void;
  onSignedIn: (password: string, channels: OtpChannels) => void;
}) {
  const [password, setPassword] = useState("");
  // Off by default: staying signed in is a choice, not a given, on shared computers.
  const [remember, setRemember] = useState(false);
  const [shown, setShown] = useState(false);
  const [capsLock, setCapsLock] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [field, setField] = useState<"username" | "password" | null>(null);
  const [loading, setLoading] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (loading) return;
    if (!username.trim()) return setField("username");
    if (!password) return setField("password");
    setField(null);
    setProblem(null);
    setLoading(true);
    try {
      const result = await loginAction(username, password, remember);
      if (result.success && result.challenge) return onSignedIn(password, result.challenge);
      if (result.success) throw new Error("Sign-in returned no challenge");
      setProblem({
        message:
          result.error ??
          "We couldn't sign you in. Check your username and password and try again.",
        tone: result.locked ? "warn" : "crit",
      });
    } catch {
      setProblem({ message: CONNECTION_ERROR });
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeading title="Sign in">Sign in to the Stride Pay back office.</AuthHeading>
      {problem && <AuthAlert tone={problem.tone}>{problem.message}</AuthAlert>}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <AuthField
          label="Username"
          type="text"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect="off"
          autoFocus
          spellCheck={false}
          value={username}
          onChange={(event) => {
            onUsernameChange(event.target.value);
            setField(null);
          }}
          error={field === "username" ? "Enter your username." : undefined}
          disabled={loading}
        />
        <AuthField
          label="Password"
          type={shown ? "text" : "password"}
          autoComplete="current-password"
          value={password}
          onChange={(event) => {
            setPassword(event.target.value);
            setField(null);
          }}
          onKeyUp={(event) => setCapsLock(event.getModifierState("CapsLock"))}
          onBlur={() => setCapsLock(false)}
          error={field === "password" ? "Enter your password." : undefined}
          disabled={loading}
          trailing={<PasswordToggle shown={shown} onToggle={() => setShown((value) => !value)} />}
        >
          {capsLock && (
            <span role="status" className="flex items-center gap-1.5 text-note text-psp-warning">
              <ArrowBigUp size={16} aria-hidden />
              Caps Lock is on
            </span>
          )}
        </AuthField>
        <label className="-my-2 flex min-h-11 cursor-pointer items-center gap-2 text-note text-psp-ink-soft">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
            className="size-4 accent-primary"
          />
          Keep me signed in
        </label>
        <SubmitButton loading={loading} busyLabel="Signing you in">
          {loading ? "Signing in…" : "Sign in"}
        </SubmitButton>
      </form>
      {/* identity has no self-service reset: an administrator resets the credentials. */}
      <div className="flex items-start gap-3 rounded-xl bg-psp-canvas px-4 py-3 text-note text-psp-muted">
        <LifeBuoy size={18} className="mt-0.5 shrink-0 text-psp-login-navy" aria-hidden />
        <p>
          Forgot your password?{" "}
          <span className="font-semibold text-psp-ink-soft">Contact system administrator.</span>
        </p>
      </div>
      {testLogins && (
        <IdentityTestLogins
          logins={testLogins}
          onUse={(name, secret) => {
            onUsernameChange(name);
            setPassword(secret);
            setField(null);
            setProblem(null);
          }}
        />
      )}
    </>
  );
}

function ChangeStep({
  initialPassword,
  onChanged,
  onCancel,
}: {
  initialPassword: string;
  onChanged: () => void;
  onCancel: () => Promise<void>;
}) {
  const [current, setCurrent] = useState(initialPassword);
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [shown, setShown] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const rulesMet = IDENTITY_PASSWORD_RULES.every((rule) => rule.test(password));
  const reused = !!password && password === current;
  const mismatch = !!confirmation && confirmation !== password;
  const ready = !!current && rulesMet && !reused && confirmation === password;

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!ready || loading) return;
    setError("");
    setLoading(true);
    try {
      const result = await changeInitialPasswordAction(current, password);
      if (result.success) return onChanged();
      setError(result.error ?? "Couldn't change your password. Try again in a moment.");
    } catch {
      setError(CONNECTION_ERROR);
    } finally {
      setLoading(false);
    }
  }

  return (
    <>
      <AuthHeading title="Choose your own password" icon={LockKeyhole}>
        You signed in with an initial password. Replace it before you continue.
      </AuthHeading>
      {error && <AuthAlert>{error}</AuthAlert>}
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        {/* Arriving from a page redirect, the initial password isn't known yet. */}
        {!initialPassword && (
          <AuthField
            label="Initial password"
            type={shown ? "text" : "password"}
            autoComplete="current-password"
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
            disabled={loading}
          />
        )}
        <AuthField
          label="New password"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          invalid={reused}
          disabled={loading}
          trailing={<PasswordToggle shown={shown} onToggle={() => setShown((value) => !value)} />}
        >
          {reused && <FieldError>Choose a password different from the initial one.</FieldError>}
        </AuthField>
        <ul className="flex flex-col gap-2" aria-label="Password rules">
          {IDENTITY_PASSWORD_RULES.map((rule) => {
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
                <span className="sr-only">{met ? "(met)" : "(not met yet)"}</span>
              </li>
            );
          })}
        </ul>
        <AuthField
          label="Confirm new password"
          type={shown ? "text" : "password"}
          autoComplete="new-password"
          value={confirmation}
          onChange={(event) => setConfirmation(event.target.value)}
          invalid={mismatch}
          disabled={loading}
        >
          {mismatch && <FieldError>Passwords don&apos;t match yet.</FieldError>}
        </AuthField>
        <SubmitButton loading={loading} disabled={!ready} busyLabel="Changing your password">
          Change password
        </SubmitButton>
      </form>
      <button
        type="button"
        disabled={loading}
        onClick={() => void onCancel()}
        className="min-h-11 text-body font-semibold text-psp-login-link hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link"
      >
        Sign out and do this later
      </button>
    </>
  );
}

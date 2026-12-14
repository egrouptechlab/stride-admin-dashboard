"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { OtpChannels, VerifyOtpActionResult } from "@/lib/auth/actions";
import type { PasswordResetRequestResult } from "@/lib/auth/password-actions";
import { AuthShell } from "./auth-shell";
import { ForgotView, SentView } from "./views/forgot-password-views";
import { ResetDoneView, ResetView } from "./views/new-password-views";
import { OtpView } from "./views/otp-view";
import { SignInView } from "./views/sign-in-view";
import { TestAccess } from "./views/test-access";
import { WelcomeView } from "./views/welcome-view";

export function safeRedirectTarget(value: string | null): string {
  // "/" sends the user on to their workspace (see app/page.tsx).
  if (!value || !value.startsWith("/")) return "/";
  // Resolve the way the browser will: URL parsing drops tabs and newlines, so
  // "/\t/evil.com" becomes "//evil.com". Only a same-origin result is safe.
  const base = "http://portal.invalid";
  const url = new URL(value, base);
  return url.origin === base ? `${url.pathname}${url.search}${url.hash}` : "/";
}

/**
 * Mock mode only: the demo account the form is prefilled with, and the test accounts listed under
 * the sign-in form. Live mode gets none of this.
 */
export interface DemoCredentials {
  username: string;
  password: string;
  otp: string;
  accounts: readonly { username: string; name: string; role: string }[];
}

type View = "login" | "otp" | "forgot" | "sent" | "reset" | "done" | "welcome";
type SignedInUser = NonNullable<VerifyOtpActionResult["user"]>;

/**
 * The whole sign-in experience on one route: password, one-time code and
 * welcome, plus the shared OTP-based password-reset path.
 */
export function LoginForm({ demo }: { demo?: DemoCredentials }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTarget = safeRedirectTarget(searchParams.get("redirect"));

  // Sent here by requireSession when the account must change its password (spec X-01).
  const changeRequired = searchParams.get("change") === "required";
  const [view, setView] = useState<View>(changeRequired ? "forgot" : "login");
  // Shared by the sign-in and forgot-password fields, as in the design.
  // Mock mode prefills the demo account so the prototype can be walked through in one click.
  const [email, setEmail] = useState(demo?.username ?? "");
  const [notice, setNotice] = useState("");
  const [channels, setChannels] = useState<OtpChannels | null>(null);
  const [resetPhone, setResetPhone] = useState("");
  const [resetExpiresAt, setResetExpiresAt] = useState("");
  const [resetCode, setResetCode] = useState("");
  const [user, setUser] = useState<SignedInUser | null>(null);

  function showSignIn(message = "") {
    setNotice(message);
    setView("login");
  }

  // When the step changes, start keyboard and screen-reader users at the new step: a step that
  // puts the cursor in its own field (the code step) keeps it, otherwise its heading takes focus.
  // Not on first load, where the page opens normally.
  const firstView = useRef(true);
  useEffect(() => {
    if (firstView.current) {
      firstView.current = false;
      return;
    }
    const active = document.activeElement;
    if (active instanceof HTMLElement && active !== document.body && !active.closest("[hidden]"))
      return;
    const heading = Array.from(document.querySelectorAll<HTMLElement>("main h1")).find(
      (element) => !element.closest("[hidden]")
    );
    heading?.focus();
  }, [view]);

  // The welcome view opens the portal on a timer or a click, whichever is first.
  const opened = useRef(false);
  const openPortal = useCallback(() => {
    if (opened.current) return;
    opened.current = true;
    router.push(redirectTarget);
  }, [router, redirectTarget]);

  return (
    <AuthShell>
      {(view === "login" || view === "otp") && (
        <div
          hidden={view !== "login"}
          className={view === "login" ? "flex flex-col gap-6" : undefined}
        >
          <SignInView
            key={notice}
            email={email}
            onEmailChange={setEmail}
            initialPassword={demo?.password}
            notice={notice}
            onChallenge={(sentTo) => {
              setChannels(sentTo);
              setView("otp");
            }}
            onForgot={() => setView("forgot")}
          />
          {demo?.accounts.length ? <TestAccess demo={demo} /> : null}
        </div>
      )}
      {view === "otp" && channels && (
        <OtpView
          channels={channels}
          onVerified={(signedIn) => {
            setUser(signedIn ?? null);
            setView("welcome");
          }}
          onExpired={showSignIn}
          onBack={() => showSignIn()}
        />
      )}
      {view === "welcome" && user && <WelcomeView user={user} onOpen={openPortal} />}
      {view === "forgot" && (
        <ForgotView
          email={email}
          onEmailChange={setEmail}
          onSent={(maskedPhone, expiresAt) => {
            setResetPhone(maskedPhone);
            setResetExpiresAt(expiresAt);
            setView("sent");
          }}
          onBack={() => showSignIn()}
          required={changeRequired}
        />
      )}
      {view === "sent" && (
        <SentView
          email={email}
          maskedPhone={resetPhone}
          expiresAt={resetExpiresAt}
          onResent={(result: PasswordResetRequestResult) => {
            if (result.maskedPhone) setResetPhone(result.maskedPhone);
            if (result.expiresAt) setResetExpiresAt(result.expiresAt);
          }}
          onVerified={(code) => {
            setResetCode(code);
            setView("reset");
          }}
          onBack={() => showSignIn()}
        />
      )}
      {view === "reset" && (
        <ResetView
          email={email}
          code={resetCode}
          onDone={() => setView("done")}
          onRequestNewCode={() => setView("forgot")}
        />
      )}
      {view === "done" && <ResetDoneView onContinue={() => showSignIn()} />}
    </AuthShell>
  );
}

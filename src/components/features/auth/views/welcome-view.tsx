"use client";

import { useEffect } from "react";
import { ArrowRight } from "lucide-react";
import type { VerifyOtpActionResult } from "@/lib/auth/actions";

const REDIRECT_MS = 1500;

interface WelcomeViewProps {
  user: NonNullable<VerifyOtpActionResult["user"]>;
  onOpen: () => void;
}

/** Shown once signed in; opens the portal after a short pause, or at once on click. */
export function WelcomeView({ user, onOpen }: WelcomeViewProps) {
  useEffect(() => {
    const timer = setTimeout(onOpen, REDIRECT_MS);
    return () => clearTimeout(timer);
  }, [onOpen]);

  return (
    <>
      <div className="flex flex-col items-start gap-2">
        <span className="mb-1.5 grid size-12 place-items-center rounded-full bg-psp-login-navy text-title font-semibold text-white">
          {user.initials}
        </span>
        <h1
          tabIndex={-1}
          className="font-heading text-figure leading-tight font-semibold tracking-tight outline-none"
        >
          Welcome back, {user.firstName}
        </h1>
        <p className="text-body text-psp-muted">
          {user.role ? `Signed in as ${user.role}. ` : ""}Opening the back office…
        </p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-psp-neutral-soft">
        <div className="h-full animate-[auth-progress_1.5s_linear_forwards] rounded-full bg-psp-login-navy motion-reduce:w-full motion-reduce:animate-none" />
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="flex h-[52px] w-full items-center justify-center gap-2 rounded-xl bg-psp-login-navy text-title font-semibold text-white hover:bg-psp-login-navy-strong focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-psp-login-link"
      >
        Continue now
        <ArrowRight size={18} aria-hidden />
      </button>
    </>
  );
}

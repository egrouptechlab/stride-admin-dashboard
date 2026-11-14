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
        <span className="mb-1.5 grid h-14 w-14 place-items-center rounded-full bg-psp-brand text-heading font-bold text-white">
          {user.initials}
        </span>
        <h2 className="font-heading text-display font-bold">Welcome back, {user.firstName}</h2>
        <p className="text-title text-psp-faint">
          {user.role ? `Signed in as ${user.role}. ` : ""}Taking you to your workspace…
        </p>
      </div>
      <div className="h-1.5 overflow-hidden rounded-full bg-psp-neutral-soft">
        <div className="h-full animate-[auth-progress_1.5s_linear_forwards] rounded-full bg-psp-brand motion-reduce:w-full motion-reduce:animate-none" />
      </div>
      <button
        type="button"
        onClick={onOpen}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-[10px] bg-psp-ink text-title font-semibold text-white hover:bg-black"
      >
        Continue now
        <ArrowRight size={20} aria-hidden />
      </button>
    </>
  );
}

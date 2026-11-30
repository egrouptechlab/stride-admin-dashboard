import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/portal/brand-mark";

/**
 * The frame of every sign-in screen, for Stride Pay staff: one white card centred on the portal's
 * canvas, as every page is, the logo above it and the staff notice below. Nothing sits beside the card, so
 * the page stays balanced at every width.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-7 bg-psp-canvas px-4 py-10 font-sans text-psp-ink">
      <BrandMark size="lg" />
      <div className="flex w-full max-w-[420px] flex-col gap-6 rounded-xl bg-white px-[clamp(20px,6vw,32px)] py-8 shadow-[0_24px_50px_-28px_rgb(74_52_24/0.35),0_1px_3px_rgb(74_52_24/0.08)]">
        {children}
      </div>
      <footer className="flex max-w-[420px] flex-col items-center gap-1 text-center text-note text-psp-ink-soft">
        <span className="flex items-center gap-1.5">
          <ShieldCheck size={16} className="shrink-0 text-psp-ink-soft" aria-hidden />
          For authorised Stride Pay staff. Every action is recorded.
        </span>
        <span>Can&apos;t sign in? Contact your system administrator.</span>
      </footer>
    </main>
  );
}

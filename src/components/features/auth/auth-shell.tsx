import type { ReactNode } from "react";
import { ShieldCheck } from "lucide-react";
import { BrandMark } from "@/components/portal/brand-mark";
import { AuthPanel } from "./auth-panel";

/**
 * The frame of every sign-in screen, for Stride Pay staff: one large white card on warm stone
 * (the sidebar's colour, a step warmer than the portal's canvas), filling the window. The step's form sits on the left under the logo; on wide
 * screens a warm panel on the right says what the portal is for over a preview of its dashboards.
 * Below `lg` the panel drops away and the form stands alone.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="flex min-h-screen bg-psp-sidebar p-3 font-sans text-psp-ink sm:p-5 lg:p-6">
      <div className="grid w-full rounded-xl bg-white p-3 shadow-[0_24px_50px_-32px_rgb(74_52_24/0.3),0_1px_3px_rgb(74_52_24/0.06)] lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:p-4">
        <div className="flex flex-col px-[clamp(16px,5vw,80px)] py-8">
          <BrandMark size="md" />
          <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col justify-center gap-6 py-10">
            {children}
          </div>
          <footer className="flex items-center justify-center gap-1.5 text-center text-note text-psp-muted">
            <ShieldCheck size={16} className="shrink-0" aria-hidden />
            For authorised Stride Pay users. Every action is recorded.
          </footer>
        </div>
        <AuthPanel />
      </div>
    </main>
  );
}

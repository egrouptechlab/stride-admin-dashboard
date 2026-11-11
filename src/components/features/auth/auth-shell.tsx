import type { ReactNode } from "react";
import Image from "next/image";
import { ShieldCheck } from "lucide-react";
// Imported, so the URL carries a hash of the file and a new logo is never served from cache.
import logo from "../../../../public/onwards-logo.png";

/** What the portal covers, in terms that hold for PSP staff and merchant users alike. */
const AREAS = [
  { name: "Collections", focus: "Payments in, references, receipts", bar: "bg-psp-sky" },
  { name: "Payouts", focus: "Money out, approvals, beneficiaries", bar: "bg-psp-brand" },
  { name: "Balances", focus: "Available, reserved, on hold", bar: "bg-psp-workspace-onboarding" },
  { name: "Statements", focus: "Every entry, reconciled", bar: "bg-psp-brand-line" },
];

/**
 * The frame of every auth screen: the brand hero fills the page and the card holding
 * `children` sits over it on the right (above it, on narrow screens).
 */
export function AuthShell({ children }: { children: ReactNode }) {
  return (
    <main className="relative grid min-h-screen grid-cols-1 overflow-hidden bg-psp-navy font-sans text-psp-ink min-[1040px]:grid-cols-2 min-[1040px]:grid-rows-[1fr_auto]">
      <section className="order-2 flex flex-col justify-between gap-10 px-[clamp(28px,5vw,64px)] py-8 min-[1040px]:order-1 min-[1040px]:py-11">
        {/* The logo's swirl, echoed: a sky ring and an orange arc behind the copy. */}
        <div className="pointer-events-none absolute -top-[250px] -right-[230px] h-[440px] w-[440px] rounded-full border-[48px] border-psp-sky opacity-25" />
        <div className="pointer-events-none absolute -top-[170px] -right-[150px] h-[300px] w-[300px] rounded-full border-2 border-psp-accent/40" />
        <div className="pointer-events-none absolute -right-[90px] -bottom-[120px] h-60 w-60 rounded-full bg-psp-brand opacity-40" />
        <div className="relative self-start rounded-[14px] bg-white px-4 py-3">
          <Image
            src={logo}
            alt="Onwards"
            width={355}
            height={120}
            className="block h-auto w-40"
            priority
          />
        </div>
        <div className="relative z-10 flex flex-col gap-[22px]">
          <p className="font-heading text-sm font-bold tracking-[0.18em] text-psp-sky uppercase">
            PSP Back Office
          </p>
          {/* Each sentence stays on one line, so the size follows the panel's width. */}
          <h1 className="font-heading text-[clamp(26px,8.4vw,60px)] leading-[0.98] font-bold whitespace-nowrap text-white min-[1040px]:text-[clamp(34px,3.2vw,52px)]">
            <span className="block">Money in. Money out.</span>{" "}
            <span className="block text-psp-sky">Books that balance.</span>
          </h1>
          <p className="max-w-[470px] text-[17px] leading-[1.55] text-pretty text-psp-brand-line">
            Collect payments, send payouts and follow every shilling from request to statement, with
            every action checked and recorded.
          </p>
        </div>
        <div className="relative z-10 flex max-w-[520px] flex-col gap-4">
          <p className="text-xs font-bold tracking-[0.14em] text-psp-brand-line uppercase">
            Your payments in one place
          </p>
          <ul className="grid grid-cols-2 gap-x-4 gap-y-5 sm:grid-cols-4 sm:gap-2">
            {AREAS.map((area) => (
              <li key={area.name} className="flex flex-col gap-2">
                <span className={`h-1 rounded-sm ${area.bar}`} />
                <span className="font-heading text-[17px] leading-none font-bold text-white">
                  {area.name}
                </span>
                <span className="text-[11.5px] leading-[1.3] text-psp-brand-line">
                  {area.focus}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="relative z-10 order-1 flex items-center justify-center px-5 pt-10 pb-2 min-[1040px]:order-2 min-[1040px]:justify-start min-[1040px]:py-10 min-[1040px]:pr-8 min-[1040px]:pl-2">
        <div className="flex w-full max-w-[580px] flex-col gap-5 rounded-[20px] border border-psp-line bg-white px-[clamp(22px,4vw,44px)] pt-7 pb-6 shadow-[0_30px_70px_-20px_rgba(0,0,0,.55),0_2px_6px_rgba(0,0,0,.08)] min-[1040px]:w-full">
          {children}
        </div>
      </section>
      <footer className="relative z-10 order-3 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 px-[clamp(28px,5vw,64px)] py-5 text-[13px] text-psp-brand-line min-[1040px]:col-span-2">
        <span className="flex items-center gap-1.5">
          <ShieldCheck size={17} className="shrink-0 text-psp-success-line" aria-hidden />
          Authorised users only. Every action is recorded.
        </span>
        <span>Need access? Ask your account administrator.</span>
      </footer>
    </main>
  );
}

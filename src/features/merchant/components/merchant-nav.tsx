"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import type { ServiceRead } from "@/features/collections/service/api";
import { cn } from "@/lib/utils";
import type { MerchantBalance } from "../model";
import { BalanceCards } from "./balance-cards";

const TABS = [
  { href: "/merchant", label: "Overview" },
  { href: "/merchant/payouts", label: "Payouts", permission: "payouts" as const },
  { href: "/merchant/collections", label: "Collections", permission: "collections" as const },
];

/**
 * The Merchant workspace's one page (MER-01 to MER-03): heading, balance cards, then a tab for
 * each section the caller may see. Replaces the three-item sidebar (decided 2026-12-26): the
 * workspace has nowhere else to go, so the page carries its own navigation.
 */
export function MerchantNav({
  balances,
  canPayouts,
  canCollections,
}: {
  balances: ServiceRead<MerchantBalance[]>;
  canPayouts: boolean;
  canCollections: boolean;
}) {
  const pathname = usePathname();
  const tabs = TABS.filter(
    (tab) =>
      tab.permission === undefined || (tab.permission === "payouts" ? canPayouts : canCollections)
  );
  const active = tabs.find((tab) => tab.href === pathname) ?? tabs[0];
  return (
    <>
      <PageHeading title={active.label} section="Merchant" />
      <div className="mb-6">
        <BalanceCards balances={balances} />
      </div>
      <nav aria-label="Merchant sections" className="mb-5 flex gap-1 border-b border-psp-line">
        {tabs.map((tab) => (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={tab.href === pathname ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-3 py-2 text-body font-medium",
              tab.href === pathname
                ? "border-psp-accent-strong text-psp-ink"
                : "border-transparent text-psp-muted hover:text-psp-ink"
            )}
          >
            {tab.label}
          </Link>
        ))}
      </nav>
    </>
  );
}

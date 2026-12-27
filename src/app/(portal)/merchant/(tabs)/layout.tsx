import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { getMerchantActivity, getMerchantBalances, getMerchantStats } from "@/features/merchant/api";
import { MerchantActivityProvider } from "@/features/merchant/components/activity-context";
import { MerchantActivityFilterBar } from "@/features/merchant/components/activity-filter-bar";
import { MerchantNav } from "@/features/merchant/components/merchant-nav";

/** The Overview tab's own default period, before the merchant picks a different one. */
const DEFAULT_ACTIVITY_SELECTION = { preset: "7" } as const;

/**
 * The Merchant workspace's shared page frame (MER-01 to MER-03): the breadcrumb, the Overview
 * tab's period filter (fetched here so it stays visible switching between every tab, just below
 * the breadcrumb), the balance and stat cards, the tab bar, then whichever tab's own page renders
 * as `children`. Scoped to the tabs only (a route group) so the Payouts and Collections detail
 * pages, outside it, stay a focused single record. One service being down never hides what the
 * others answered.
 */
export default async function MerchantTabsLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantDashboardView)) notFound();
  const [balances, stats, activity] = await Promise.all([
    getMerchantBalances(),
    getMerchantStats(),
    getMerchantActivity(DEFAULT_ACTIVITY_SELECTION).catch(() => null),
  ]);
  return (
    <MerchantActivityProvider
      initial={activity}
      initialError={activity ? null : "Could not load the activity. Refresh to try again."}
    >
      <MerchantNav
        balances={balances}
        stats={stats}
        canPayouts={hasPermission(session.grants, PERMISSIONS.merchantPayoutView)}
        canCollections={hasPermission(session.grants, PERMISSIONS.merchantCollectionView)}
        belowHeading={<MerchantActivityFilterBar />}
      />
      {children}
    </MerchantActivityProvider>
  );
}

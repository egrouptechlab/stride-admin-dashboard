import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { getMerchantBalances } from "@/features/merchant/api";
import { MerchantNav } from "@/features/merchant/components/merchant-nav";

/**
 * The Merchant workspace's shared page frame (MER-01 to MER-03): one balance read and the tab
 * bar, above whichever tab's own page renders as `children`. Scoped to the tabs only (a route
 * group) so the Payouts and Collections detail pages, outside it, stay a focused single record.
 */
export default async function MerchantTabsLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantDashboardView)) notFound();
  const balances = await getMerchantBalances();
  return (
    <>
      <MerchantNav
        balances={balances}
        canPayouts={hasPermission(session.grants, PERMISSIONS.merchantPayoutView)}
        canCollections={hasPermission(session.grants, PERMISSIONS.merchantCollectionView)}
      />
      {children}
    </>
  );
}

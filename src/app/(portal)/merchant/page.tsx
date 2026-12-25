import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { getMerchantOverview } from "@/features/merchant/api";
import { MerchantOverviewView } from "@/features/merchant/components/overview";

/** The Merchant workspace's home (MER-01): balance, and the five most recent payouts and collections. */
export default async function MerchantOverviewPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantDashboardView)) notFound();
  const { balances, recentPayouts, recentCollections } = await getMerchantOverview();
  return (
    <>
      <PageHeading title="Overview" section="Merchant" />
      <MerchantOverviewView
        balances={balances}
        recentPayouts={recentPayouts}
        recentCollections={recentCollections}
      />
    </>
  );
}

import { notFound } from "next/navigation";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { getMerchantOverview } from "@/features/merchant/api";
import { MerchantOverviewView } from "@/features/merchant/components/overview";

/** The Merchant workspace's Overview tab (MER-01): its five most recent payouts and collections. */
export default async function MerchantOverviewPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.merchantDashboardView)) notFound();
  const { recentPayouts, recentCollections } = await getMerchantOverview();
  return (
    <MerchantOverviewView recentPayouts={recentPayouts} recentCollections={recentCollections} />
  );
}

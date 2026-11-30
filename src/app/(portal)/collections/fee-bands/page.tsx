import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { configApi } from "@/features/collections/config/api";
import { FeeBandsReport } from "@/features/collections/config/components/fee-bands";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/**
 * Every collection fee plan's bands in one list. collection-service has no list of all tiers, so
 * this reads the plans, then each plan's tiers.
 */
export default async function FeeBandsPage({ searchParams }: PageProps<"/collections/fee-bands">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { plan } = await searchParams;
  const planCode = (Array.isArray(plan) ? plan[0] : plan) ?? "";
  const plans = await (await lookupApi()).feePlans();
  const heading = (
    <PageHeading
      title="Fee bands"
      section="Collections"
      description="What each fee plan charges, band by band; the service picks the band by payment amount"
    />
  );
  if (!plans.ok)
    return (
      <>
        {heading}
        <ServiceErrorNotice error={plans.error} />
      </>
    );
  const byPlan = await (await configApi()).bandsByPlan(plans.data.plans.map((item) => item.id));
  return (
    <>
      {heading}
      <FeeBandsReport
        plans={plans.data.plans}
        bands={[...byPlan].map(([feePlanId, bands]) => ({ feePlanId, bands }))}
        canManage={hasPermission(session.grants, PERMISSIONS.feeManage)}
        initialPlan={/^[A-Za-z0-9_-]{1,40}$/.test(planCode) ? planCode : ""}
      />
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { configApi } from "@/features/collections/config/api";
import { lookupApi } from "@/features/collections/service/api";
import { FeePlanList } from "@/features/collections/service/components/fee-plans";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/** Collection fee plans, live from collection-service (`/config/fee-plans`); changes need `psp.fee.manage`. */
export default async function FeePlansPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const lookup = await lookupApi();
  const canManage = hasPermission(session.grants, PERMISSIONS.feeManage);
  const [result, configuration] = await Promise.all([
    lookup.feePlans(),
    canManage ? lookup.configuration() : null,
  ]);
  const currencies = configuration?.currencies.ok ? configuration.currencies.data : [];
  const bands = result.ok
    ? await (await configApi()).bandsByPlan(result.data.plans.map((plan) => plan.id))
    : new Map();
  return (
    <>
      <PageHeading title="Collection fee plans" section="Collections" />
      {result.ok ? (
        <>
          {result.data.currenciesError && (
            <AlertBanner tone="warning">
              Currency codes could not be loaded ({result.data.currenciesError.message}); plans show
              their currency id instead.
            </AlertBanner>
          )}
          <FeePlanList
            plans={result.data.plans}
            bands={[...bands].map(([feePlanId, read]) => ({ feePlanId, bands: read }))}
            currencies={currencies}
            canManage={canManage}
          />
        </>
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}

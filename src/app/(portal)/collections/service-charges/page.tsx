import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { mapLimit, SERVICE_FAN_OUT } from "@/lib/limit";
import { configApi } from "@/features/collections/config/api";
import { ServiceCharges } from "@/features/collections/config/components/service-charges";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/** The most merchants one read returns (the service's page size limit). */
const MERCHANTS = 100;

/**
 * Every merchant service with the charges in force on it now. collection-service has no list of
 * all charges, so this reads merchants, then each one's services, then each service's charges.
 */
export default async function ServiceChargesPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const api = await configApi();
  const lookup = await lookupApi();
  const [merchants, feePlans, configuration] = await Promise.all([
    api.merchants({ search: "", merchantCode: "", identityStatus: "", page: 1 }, MERCHANTS),
    lookup.feePlans(),
    lookup.configuration(),
  ]);
  const heading = (
    <PageHeading
      title="Service charges"
      section="Collections"
      description="What each merchant service is charged, by which fee plan, and who pays"
    />
  );
  if (!merchants.ok)
    return (
      <>
        {heading}
        <ServiceErrorNotice error={merchants.error} />
      </>
    );

  // One read per merchant, then per service: capped, so a long list never floods the service.
  const rows = await mapLimit(merchants.data.records, SERVICE_FAN_OUT, async (merchant) => {
    const services = await api.services(merchant.id);
    return {
      merchant,
      services: services.ok
        ? {
            ok: true as const,
            data: await mapLimit(services.data, SERVICE_FAN_OUT, async (service) => ({
              ...service,
              charges: await api.charges(service.id),
            })),
          }
        : services,
    };
  });
  const plans = feePlans.ok ? feePlans.data.plans : [];
  const bands = await api.bandsByPlan(plans.map((plan) => plan.id));
  const { totalRecords } = merchants.data;
  return (
    <>
      {heading}
      <ServiceCharges
        rows={rows}
        truncated={totalRecords > rows.length ? { shown: rows.length, total: totalRecords } : null}
        options={{
          chargeTypes: configuration.chargeTypes.ok ? configuration.chargeTypes.data : [],
          feePlans: plans,
          paybills: [],
        }}
        chargeTypes={configuration.chargeTypes.ok ? configuration.chargeTypes.data : []}
        bands={[...bands].map(([feePlanId, read]) => ({ feePlanId, bands: read }))}
        canAssign={hasPermission(session.grants, PERMISSIONS.feeManage)}
      />
    </>
  );
}

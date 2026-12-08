import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { configApi } from "@/features/collections/config/api";
import { configLookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { ProviderTariffs } from "@/features/payouts/components/provider-tariffs";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";

/** Payout provider tariffs (`/config/provider-tariffs`): the provider fee each payout type adds. */
export default async function ProviderTariffsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const canManage = hasPermission(session.grants, PERMISSIONS.payoutFeeManage);

  const api = await configApi("payout");
  const lookup = await configLookupApi("payout");
  const [tariffs, providers, plans, configuration] = await Promise.all([
    api.providerTariffs(),
    api.providers(),
    lookup.feePlans(),
    lookup.configuration(),
  ]);
  // Names are only for display; the list still reads when one of them can't be loaded.
  return (
    <>
      <PageHeading
        title="Provider tariffs"
        section="Payouts"
        description="The provider fee each payout type adds, by dates"
      />
      {tariffs.ok ? (
        <ProviderTariffs
          tariffs={tariffs.data}
          providers={providers.ok ? providers.data : []}
          feePlans={plans.ok ? plans.data.plans : []}
          chargeTypes={
            configuration.chargeTypes.ok
              ? configuration.chargeTypes.data.filter((item) => item.category === "PROVIDER")
              : []
          }
          canManage={canManage}
        />
      ) : (
        <ServiceErrorNotice error={tariffs.error} />
      )}
    </>
  );
}

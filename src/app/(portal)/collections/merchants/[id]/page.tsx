import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { configApi } from "@/features/collections/config/api";
import { MerchantDetail } from "@/features/collections/config/components/merchant-detail";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/**
 * One merchant's collection configuration: settings, services and the charges in force on each,
 * paybill links and webhook endpoints. Each section reads its own endpoint, so one failing never
 * hides the rest.
 */
export default async function MerchantPage({ params }: PageProps<"/collections/merchants/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const { id } = await params;
  if (!/^\d{1,18}$/.test(id)) notFound();
  const merchantId = Number(id);
  const api = await configApi();
  const merchant = await api.merchant(merchantId);
  if (!merchant.ok && merchant.error.status === 404) notFound();
  if (!merchant.ok)
    return (
      <>
        <PageHeading title="Merchant" section="Collections / Merchants" />
        <ServiceErrorNotice error={merchant.error} />
      </>
    );

  const lookup = await lookupApi();
  const [services, links, webhooks, paybills, feePlans, configuration] = await Promise.all([
    api.services(merchantId),
    api.links(merchantId),
    api.webhooks(merchantId),
    api.paybills(),
    lookup.feePlans(),
    lookup.configuration(),
  ]);
  // Each service's charges in force now: one read per service, side by side.
  const withCharges = services.ok
    ? {
        ok: true as const,
        data: await Promise.all(
          services.data.map(async (service) => ({
            ...service,
            charges: await api.charges(service.id),
          }))
        ),
      }
    : services;

  const can = {
    edit: hasPermission(session.grants, PERMISSIONS.merchantEdit),
    fees: hasPermission(session.grants, PERMISSIONS.feeManage),
    paybills: hasPermission(session.grants, PERMISSIONS.providerManage),
  };
  return (
    <>
      <PageHeading
        title={merchant.data.tradingName}
        section="Collections / Merchants"
        description={
          merchant.data.merchantCode ? `Merchant code ${merchant.data.merchantCode}` : undefined
        }
      />
      <MerchantDetail
        merchant={merchant.data}
        services={withCharges}
        links={links}
        webhooks={webhooks}
        options={{
          chargeTypes: configuration.chargeTypes.ok ? configuration.chargeTypes.data : [],
          feePlans: feePlans.ok ? feePlans.data.plans : [],
          paybills: paybills.ok ? paybills.data : [],
        }}
        can={can}
      />
    </>
  );
}

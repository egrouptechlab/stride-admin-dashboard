import "server-only";
import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS, type PermissionCode } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { mapLimit, SERVICE_FAN_OUT } from "@/lib/limit";
import { configLookupApi } from "../service/api";
import { Configuration } from "../service/components/configuration";
import { FeePlanDetail, FeePlanList } from "../service/components/fee-plans";
import { ServiceErrorNotice } from "../service/components/parts";
import { configApi } from "./api";
import { ChargeTypes } from "./components/charge-types";
import { ConfigServiceProvider } from "./components/config-service";
import { FeeBandsReport } from "./components/fee-bands";
import { MerchantDetail } from "./components/merchant-detail";
import { MerchantList } from "./components/merchants";
import { ServiceCharges } from "./components/service-charges";
import { SERVICE_LABEL, type ConfigService } from "./model";
import { merchantQuerySchema } from "./schemas";

/*
 * The configuration pages, once for both services: Collections pages call these with
 * "collection", Payouts pages with "payout". collection-service and payout-service share the
 * dashboard's `/config/**` routes; what differs is the section, the permissions and a few fields
 * (payout services are read-only and there are no paybills).
 */

/** Each service's section name and the permissions that guard it. */
const SECTION: Record<
  ConfigService,
  { name: string; view: PermissionCode; fees: PermissionCode; noun: string }
> = {
  collection: {
    name: "Collections",
    view: PERMISSIONS.collectionView,
    fees: PERMISSIONS.feeManage,
    noun: "Collection",
  },
  payout: {
    name: "Payouts",
    view: PERMISSIONS.payoutView,
    fees: PERMISSIONS.payoutFeeManage,
    noun: "Payout",
  },
};

/** The session, or a 404 for anyone without the section's view permission. */
async function viewer(service: ConfigService) {
  const session = await requireSession();
  if (!hasPermission(session.grants, SECTION[service].view)) notFound();
  const can = (permission: PermissionCode) => hasPermission(session.grants, permission);
  return { can, fees: can(SECTION[service].fees) };
}

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Fee plans (`/config/fee-plans`) with each plan's bands. */
export async function FeePlansScreen({ service }: { service: ConfigService }) {
  const { fees } = await viewer(service);
  const lookup = await configLookupApi(service);
  const [result, configuration] = await Promise.all([
    lookup.feePlans(),
    fees ? lookup.configuration() : null,
  ]);
  const currencies = configuration?.currencies.ok ? configuration.currencies.data : [];
  const bands = result.ok
    ? await (await configApi(service)).bandsByPlan(result.data.plans.map((plan) => plan.id))
    : new Map();
  return (
    <ConfigServiceProvider service={service}>
      <PageHeading title={`${SECTION[service].noun} fee plans`} section={SECTION[service].name} />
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
            canManage={fees}
          />
        </>
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </ConfigServiceProvider>
  );
}

/** One fee plan and its bands. */
export async function FeePlanScreen({ service, id }: { service: ConfigService; id: string }) {
  const { fees } = await viewer(service);
  if (!/^\d{1,18}$/.test(id)) notFound();
  const lookup = await configLookupApi(service);
  const [result, configuration] = await Promise.all([
    lookup.feePlan(Number(id)),
    fees ? lookup.configuration() : null,
  ]);
  const currencies = configuration?.currencies.ok ? configuration.currencies.data : [];
  if (!result.ok && result.error.status === 404) notFound();
  return (
    <ConfigServiceProvider service={service}>
      <PageHeading
        title={result.ok ? result.data.plan.name : "Fee plan"}
        section={`${SECTION[service].name} / Fee plans`}
      />
      {result.ok ? (
        <FeePlanDetail
          plan={result.data.plan}
          tiers={result.data.tiers}
          canManage={fees}
          currencies={currencies}
        />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </ConfigServiceProvider>
  );
}

/**
 * Every fee plan's bands in one list. The service has no list of all tiers, so this reads the
 * plans, then each plan's tiers.
 */
export async function FeeBandsScreen({
  service,
  plan,
}: {
  service: ConfigService;
  plan: string | string[] | undefined;
}) {
  const { fees } = await viewer(service);
  const planCode = first(plan) ?? "";
  const plans = await (await configLookupApi(service)).feePlans();
  const heading = (
    <PageHeading
      title="Fee bands"
      section={SECTION[service].name}
      description="What each fee plan charges, band by band; the service picks the band by amount"
    />
  );
  if (!plans.ok)
    return (
      <>
        {heading}
        <ServiceErrorNotice error={plans.error} />
      </>
    );
  const byPlan = await (
    await configApi(service)
  ).bandsByPlan(plans.data.plans.map((item) => item.id));
  return (
    <ConfigServiceProvider service={service}>
      {heading}
      <FeeBandsReport
        plans={plans.data.plans}
        bands={[...byPlan].map(([feePlanId, bands]) => ({ feePlanId, bands }))}
        canManage={fees}
        initialPlan={/^[A-Za-z0-9_-]{1,40}$/.test(planCode) ? planCode : ""}
      />
    </ConfigServiceProvider>
  );
}

/** Charge types (`/config/charge-types`). */
export async function ChargeTypesScreen({ service }: { service: ConfigService }) {
  const { fees } = await viewer(service);
  const lookup = await configLookupApi(service);
  const [{ chargeTypes }, plans] = await Promise.all([
    lookup.configuration(),
    // payout-service's charge types name a default plan.
    service === "payout" ? lookup.feePlans() : null,
  ]);
  return (
    <ConfigServiceProvider service={service}>
      <PageHeading
        title="Charge types"
        section={SECTION[service].name}
        description="What each fee is for and where it's booked; fee plans set the amounts"
      />
      {chargeTypes.ok ? (
        <ChargeTypes
          items={chargeTypes.data}
          canManage={fees}
          feePlans={plans?.ok ? plans.data.plans : []}
        />
      ) : (
        <ServiceErrorNotice error={chargeTypes.error} />
      )}
    </ConfigServiceProvider>
  );
}

/** Countries and currencies, switchable with `backoffice.provider.manage`, plus a count of charge types. */
export async function ConfigurationScreen({ service }: { service: ConfigService }) {
  const { can } = await viewer(service);
  const data = await (await configLookupApi(service)).configuration();
  return (
    <ConfigServiceProvider service={service}>
      <PageHeading title="Configuration" section={SECTION[service].name} />
      <Configuration {...data} canManage={can(PERMISSIONS.providerManage)} />
    </ConfigServiceProvider>
  );
}

/** Merchants (`GET /config/merchants`), filtered and paged by the service. */
export async function MerchantsScreen({
  service,
  params,
}: {
  service: ConfigService;
  params: Record<string, string | string[] | undefined>;
}) {
  const { can } = await viewer(service);
  const query = merchantQuerySchema.parse({
    search: first(params.search) ?? "",
    merchantCode: first(params.merchantCode) ?? "",
    identityStatus: first(params.identityStatus) ?? "",
    page: first(params.page) ?? "1",
    size: first(params.size) ?? "",
  });
  const api = await configApi(service);
  // The register's totals by identity status: one-row reads of the unfiltered list.
  const total = (identityStatus: string) =>
    api
      .merchants({ search: "", merchantCode: "", identityStatus, page: 1 }, 1)
      .then((read) => (read.ok ? read.data.totalRecords : null));
  const [result, all, active, suspended] = await Promise.all([
    api.merchants(query),
    total(""),
    total("ACTIVE"),
    total("SUSPENDED"),
  ]);
  return (
    <ConfigServiceProvider service={service}>
      <PageHeading
        title="Merchants"
        section={SECTION[service].name}
        description={
          service === "payout"
            ? "Each merchant's code, payout services, charges and webhooks in payout-service"
            : "Each merchant's code, services, charges, paybills and webhooks in collection-service"
        }
      />
      {result.ok ? (
        <MerchantList
          page={result.data}
          query={query}
          counts={{ total: all, active, suspended }}
          canExport={can(PERMISSIONS.reportView)}
        />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </ConfigServiceProvider>
  );
}

/**
 * One merchant's configuration: settings, services and the charges in force on each, paybill
 * links (collections only) and webhook endpoints. Each section reads its own endpoint, so one
 * failing never hides the rest.
 */
export async function MerchantScreen({ service, id }: { service: ConfigService; id: string }) {
  const { can, fees } = await viewer(service);
  if (!/^\d{1,18}$/.test(id)) notFound();
  const merchantId = Number(id);
  const api = await configApi(service);
  const merchant = await api.merchant(merchantId);
  if (!merchant.ok && merchant.error.status === 404) notFound();
  const section = `${SECTION[service].name} / Merchants`;
  if (!merchant.ok)
    return (
      <>
        <PageHeading title="Merchant" section={section} />
        <ServiceErrorNotice error={merchant.error} />
      </>
    );

  const collection = service === "collection";
  const lookup = await configLookupApi(service);
  const [services, links, webhooks, paybills, feePlans, configuration] = await Promise.all([
    api.services(merchantId),
    collection ? api.links(merchantId) : null,
    api.webhooks(merchantId),
    collection ? api.paybills() : null,
    lookup.feePlans(),
    lookup.configuration(),
  ]);
  // Each service's charges in force now: one read per service, a few at a time.
  const withCharges = services.ok
    ? {
        ok: true as const,
        data: await mapLimit(services.data, SERVICE_FAN_OUT, async (item) => ({
          ...item,
          charges: await api.charges(item.id),
        })),
      }
    : services;

  return (
    <ConfigServiceProvider service={service}>
      <PageHeading
        title={merchant.data.tradingName}
        section={section}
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
          paybills: paybills?.ok ? paybills.data : [],
        }}
        can={{
          edit: can(PERMISSIONS.merchantEdit),
          fees,
          paybills: collection && can(PERMISSIONS.providerManage),
        }}
      />
    </ConfigServiceProvider>
  );
}

/** The most merchants one read returns (the services' page size limit). */
const MERCHANTS = 100;

/**
 * Every merchant service with the charges in force on it now. The services have no list of all
 * charges, so this reads merchants, then each one's services, then each service's charges.
 */
export async function ServiceChargesScreen({ service }: { service: ConfigService }) {
  const { fees } = await viewer(service);
  const api = await configApi(service);
  const lookup = await configLookupApi(service);
  const [merchants, feePlans, configuration] = await Promise.all([
    api.merchants({ search: "", merchantCode: "", identityStatus: "", page: 1 }, MERCHANTS),
    lookup.feePlans(),
    lookup.configuration(),
  ]);
  const heading = (
    <PageHeading
      title="Service charges"
      section={SECTION[service].name}
      description={`What each merchant service is charged in ${SERVICE_LABEL[service]}, by which fee plan, and who pays`}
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
            data: await mapLimit(services.data, SERVICE_FAN_OUT, async (item) => ({
              ...item,
              charges: await api.charges(item.id),
            })),
          }
        : services,
    };
  });
  const plans = feePlans.ok ? feePlans.data.plans : [];
  const bands = await api.bandsByPlan(plans.map((plan) => plan.id));
  const chargeTypes = configuration.chargeTypes.ok ? configuration.chargeTypes.data : [];
  const { totalRecords } = merchants.data;
  return (
    <ConfigServiceProvider service={service}>
      {heading}
      <ServiceCharges
        rows={rows}
        truncated={totalRecords > rows.length ? { shown: rows.length, total: totalRecords } : null}
        options={{ chargeTypes, feePlans: plans, paybills: [] }}
        chargeTypes={chargeTypes}
        bands={[...bands].map(([feePlanId, read]) => ({ feePlanId, bands: read }))}
        canAssign={fees}
      />
    </ConfigServiceProvider>
  );
}

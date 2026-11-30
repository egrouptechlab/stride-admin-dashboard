import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { configApi } from "@/features/collections/config/api";
import { MerchantList } from "@/features/collections/config/components/merchants";
import { merchantQuerySchema } from "@/features/collections/config/schemas";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";

/** Merchants in collection-service (`GET /config/merchants`), filtered and paged by the service. */
export default async function MerchantsPage({ searchParams }: PageProps<"/collections/merchants">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const params = await searchParams;
  const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
  const query = merchantQuerySchema.parse({
    search: first(params.search) ?? "",
    merchantCode: first(params.merchantCode) ?? "",
    identityStatus: first(params.identityStatus) ?? "",
    page: first(params.page) ?? "1",
    size: first(params.size) ?? "",
  });
  const api = await configApi();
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
    <>
      <PageHeading
        title="Merchants"
        section="Collections"
        description="Each merchant's code, services, charges, paybills and webhooks in collection-service"
      />
      {result.ok ? (
        <MerchantList page={result.data} query={query} counts={{ total: all, active, suspended }} />
      ) : (
        <ServiceErrorNotice error={result.error} />
      )}
    </>
  );
}

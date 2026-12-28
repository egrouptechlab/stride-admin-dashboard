import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { configApi } from "@/features/collections/config/api";
import { Paybills } from "@/features/collections/config/components/paybills";
import { lookupApi } from "@/features/collections/service/api";

/** Paybills and payment providers in collection-service; changes need `backoffice.provider.manage`. */
export default async function PaybillsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const api = await configApi();
  const [paybills, providers, configuration] = await Promise.all([
    api.paybills(),
    api.providers(),
    (await lookupApi()).configuration(),
  ]);
  return (
    <>
      <PageHeading
        title="Paybills"
        section="Collections"
        description="The paybills and tills customers pay into, and their providers"
      />
      <Paybills
        paybills={paybills}
        providers={providers}
        currencies={configuration.currencies.ok ? configuration.currencies.data : []}
        canManage={hasPermission(session.grants, PERMISSIONS.providerManage)}
      />
    </>
  );
}

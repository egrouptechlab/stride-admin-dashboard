import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { Configuration } from "@/features/collections/service/components/configuration";

/**
 * collection-service's reference data: countries and currencies, switchable with
 * `psp.provider.manage`, plus a count of charge types (`/config/charge-types`, `/countries`,
 * `/currencies`).
 */
export default async function ConfigurationPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const data = await (await lookupApi()).configuration();
  return (
    <>
      <PageHeading title="Configuration" section="Collections" />
      <Configuration
        {...data}
        canManage={hasPermission(session.grants, PERMISSIONS.providerManage)}
      />
    </>
  );
}

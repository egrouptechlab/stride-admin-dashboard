import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { configApi } from "@/features/collections/config/api";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceRegister } from "@/features/collections/service/components/service-register";
import { defaultListQuery } from "@/features/collections/service/model";
import { loadCounts, loadLookupPage } from "@/features/collections/service/report";

/**
 * Received payments: every merchant's STK and C2B receipts and those in suspense, live from
 * collection-service's back-office route (`GET /config/received-payments`), narrowed by paybill.
 */
export default async function ReceivedPaymentsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const query = defaultListQuery("receipts");
  const [api, config] = await Promise.all([lookupApi(), configApi()]);
  const [page, counts, paybills] = await Promise.all([
    loadLookupPage(api, query),
    loadCounts(api, query),
    config.paybills(),
  ]);
  return (
    <>
      <PageHeading title="Received payments" section="Collections" />
      <ServiceRegister
        initial={page.ok ? page.data : null}
        initialError={page.ok ? null : page.error}
        initialQuery={query}
        initialCounts={counts.ok ? counts.data : null}
        paybills={
          paybills.ok
            ? paybills.data.map(({ id, shortcode, name, providerName }) => ({
                id,
                shortcode,
                name,
                providerName,
              }))
            : null
        }
      />
    </>
  );
}

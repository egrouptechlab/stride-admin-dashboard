import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { ServiceRegister } from "@/features/collections/service/components/service-register";
import { defaultListQuery } from "@/features/collections/service/model";
import {
  loadCounts,
  loadLookupPage,
  loadPaybillOptions,
} from "@/features/collections/service/report";

/**
 * Payment requests across every merchant, live from collection-service's back-office route
 * (`GET /reports/payment-requests`), narrowed by paybill.
 */
export default async function PaymentRequestsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const query = defaultListQuery("requests");
  const api = await lookupApi();
  const [page, counts, paybills] = await Promise.all([
    loadLookupPage(api, query),
    loadCounts(api, query),
    loadPaybillOptions(),
  ]);
  return (
    <>
      <PageHeading title="Payment requests" section="Collections" />
      <ServiceRegister
        initial={page.ok ? page.data : null}
        initialError={page.ok ? null : page.error}
        initialQuery={query}
        initialCounts={counts.ok ? counts.data : null}
        paybills={paybills}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}

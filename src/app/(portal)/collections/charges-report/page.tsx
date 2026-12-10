import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { lookupApi } from "@/features/collections/service/api";
import { ChargeReport } from "@/features/collections/service/components/charge-report";
import { defaultChargeReportQuery } from "@/features/collections/service/model";
import { loadChargeReport, loadMerchantOptions } from "@/features/collections/service/report";

/**
 * Collection charges: every fee priced on a payment request, across every merchant, live from
 * collection-service's back-office route (`GET /reports/payment-request-charges`), with the
 * amount totalled per currency.
 */
export default async function ChargesReportPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.collectionView)) notFound();
  const query = defaultChargeReportQuery();
  const api = await lookupApi();
  const [page, merchants, configuration] = await Promise.all([
    loadChargeReport(api, query),
    loadMerchantOptions(),
    api.configuration(),
  ]);
  return (
    <>
      <PageHeading title="Collection charges" section="Collections" />
      <ChargeReport
        initial={page.ok ? page.data : null}
        initialError={page.ok ? null : page.error}
        initialQuery={query}
        merchants={merchants}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        chargeTypes={
          configuration.chargeTypes.ok
            ? configuration.chargeTypes.data.map((type) => ({
                id: type.id,
                label: type.name ? `${type.name} · ${type.code}` : type.code,
              }))
            : null
        }
      />
    </>
  );
}

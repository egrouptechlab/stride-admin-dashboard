import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { ChargeReportView } from "@/features/payouts/service/components/charge-report";
import { readChargeQuery } from "@/features/payouts/service/model";
import {
  loadChargeReport,
  loadPayoutChargeTypeOptions,
  loadPayoutMerchantOptions,
} from "@/features/payouts/service/report";

/**
 * The charges payouts carried, across merchants, live from payout-service
 * (`GET /ops/payouts/charges`), with its per-currency totals and each payer's.
 */
export default async function PayoutChargesPage({ searchParams }: PageProps<"/payouts/charges">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const query = readChargeQuery(await searchParams);
  const api = await payoutLookupApi();
  const [report, merchants, chargeTypes] = await Promise.all([
    loadChargeReport(api, query),
    loadPayoutMerchantOptions().catch(() => null),
    loadPayoutChargeTypeOptions().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payout charges" section="Payouts" />
      <ChargeReportView
        report={report.ok ? report.data : null}
        error={report.ok ? null : report.error}
        query={query}
        merchants={merchants}
        chargeTypes={chargeTypes}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}

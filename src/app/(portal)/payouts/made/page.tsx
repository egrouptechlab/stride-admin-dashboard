import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { PayoutsMade } from "@/features/payouts/service/components/payouts-made";
import { readPayoutQuery } from "@/features/payouts/service/model";
import { loadPayoutMerchantOptions } from "@/features/payouts/service/report";

/** Every merchant's paid payouts, live from payout-service (`GET /ops/payouts?status=SUCCESS`). */
export default async function PayoutsMadePage({ searchParams }: PageProps<"/payouts/made">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const query = { ...readPayoutQuery(await searchParams), status: "SUCCESS" };
  const api = await payoutLookupApi();
  const [report, merchants] = await Promise.all([
    api.made(query),
    loadPayoutMerchantOptions().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payouts made" section="Payouts" />
      <PayoutsMade
        report={report.ok ? report.data : null}
        error={report.ok ? null : report.error}
        query={query}
        merchants={merchants}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { PayoutList } from "@/features/payouts/service/components/payout-list";
import { readPayoutQuery } from "@/features/payouts/service/model";
import { loadPayoutMerchantOptions } from "@/features/payouts/service/report";

/** Every merchant's payouts, live from payout-service (`GET /ops/payouts`), filtered and paged there. */
export default async function PayoutsPage({ searchParams }: PageProps<"/payouts/list">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const query = readPayoutQuery(await searchParams);
  const api = await payoutLookupApi();
  // The cards: one-row reads of the same filters, by status (the status filter aside).
  const count = (status: string) =>
    api.count(query, status).then((read) => (read.ok ? read.data : null));
  const [page, total, success, pending, submitted, failed, unknown, merchants] = await Promise.all([
    api.list(query),
    count(""),
    count("SUCCESS"),
    count("PENDING"),
    count("SUBMITTED"),
    count("FAILED"),
    count("UNKNOWN"),
    loadPayoutMerchantOptions().catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Payout requests" section="Payouts" />
      <PayoutList
        page={page.ok ? page.data : null}
        error={page.ok ? null : page.error}
        query={query}
        counts={{
          total,
          success,
          open: pending === null || submitted === null ? null : pending + submitted,
          failed,
          unknown,
        }}
        merchants={merchants}
        canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
      />
    </>
  );
}

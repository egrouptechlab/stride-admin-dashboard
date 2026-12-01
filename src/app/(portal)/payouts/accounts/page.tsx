import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { payoutOrganisationId } from "@/lib/api/payout-service";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { ServiceErrorNotice } from "@/features/collections/service/components/parts";
import { payoutLookupApi } from "@/features/payouts/service/api";
import { PayoutAccounts } from "@/features/payouts/service/components/payout-accounts";

/** The payout sources assigned to the portal's organisation (`GET /payout/accounts`). */
export default async function PayoutAccountsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const accounts = await (await payoutLookupApi()).accounts();
  return (
    <>
      <PageHeading
        title="Payout accounts"
        section="Payouts"
        description="Where this organisation's payouts are sent from"
      />
      {accounts.ok ? (
        <PayoutAccounts accounts={accounts.data} organisationId={payoutOrganisationId()} />
      ) : (
        <ServiceErrorNotice error={accounts.error} />
      )}
    </>
  );
}

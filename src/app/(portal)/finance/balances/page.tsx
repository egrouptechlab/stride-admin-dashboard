import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasAnyPermission, hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam } from "@/lib/url-params";
import { financeApi } from "@/features/finance/api";
import { BalancesRegister } from "@/features/finance/components/balances-register";
import { ACCOUNT_LOOKS, type BalanceQuery } from "@/features/finance/model";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

/** FIN-01: merchant balances; ledger or payout viewers read, a controller freezes. */
export default async function MerchantBalancesPage({
  searchParams,
}: PageProps<"/finance/balances">) {
  const session = await requireSession();
  if (!hasAnyPermission(session.grants, [PERMISSIONS.ledgerView, PERMISSIONS.payoutView]))
    notFound();
  const params = await searchParams;
  const initialQuery: BalanceQuery = {
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
    status: enumParam(params.status, Object.keys(ACCOUNT_LOOKS)),
  };
  const page = await financeApi.balances(initialQuery).catch(() => null);
  return (
    <>
      <PageHeading title="Merchant balances" section="Finance" />
      {page ? (
        <BalancesRegister
          initial={page}
          initialQuery={initialQuery}
          canFreeze={hasPermission(session.grants, PERMISSIONS.ledgerAdjust)}
          canOpenStatements={hasPermission(session.grants, PERMISSIONS.ledgerView)}
        />
      ) : (
        <AlertBanner tone="warning">
          Merchant balances could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

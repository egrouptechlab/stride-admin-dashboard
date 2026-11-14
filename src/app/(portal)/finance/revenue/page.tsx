import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeApi } from "@/features/finance/api";
import { RevenueView } from "@/features/finance/components/revenue-view";
import { revenuePeriod } from "@/features/finance/revenue";

/**
 * FIN-08: fees earned and provider charges for a period, checked against the ledger;
 * `psp.ledger.view`, read-only. Opens on this month to date (EAT) unless the URL names a period.
 * Exporting needs `psp.report.view`.
 */
export default async function RevenuePage({ searchParams }: PageProps<"/finance/revenue">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const period = revenuePeriod(params.from, params.to);
  const [report, feeAccounts, expenseAccounts] = await Promise.all([
    financeApi.revenue(period).catch(() => null),
    // The two accounts a break is explained by, for a link to their statements.
    financeApi.accounts({ accountType: "FEE_REVENUE", pageSize: 100 }).catch(() => null),
    financeApi.accounts({ accountType: "PROVIDER_FEE_EXPENSE", pageSize: 100 }).catch(() => null),
  ]);
  const ledgerAccounts = Object.fromEntries(
    [...(feeAccounts?.items ?? []), ...(expenseAccounts?.items ?? [])].map((account) => [
      `${account.accountType}:${account.currency}`,
      account.id,
    ])
  );
  return (
    <>
      <PageHeading title="Revenue and costs" section="Finance" />
      {report ? (
        <RevenueView
          initial={report}
          initialQuery={period}
          ledgerAccounts={ledgerAccounts}
          canExport={hasPermission(session.grants, PERMISSIONS.reportView)}
        />
      ) : (
        <AlertBanner tone="warning">
          Revenue and costs could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

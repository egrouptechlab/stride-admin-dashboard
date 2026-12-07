import { notFound, redirect } from "next/navigation";
import { firstPageFor } from "@/components/portal/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { financeReportsApi } from "@/features/finance/service/api";
import { FinanceDashboardView } from "@/features/finance/service/components/dashboard-view";

/**
 * The Finance home: the dashboard, live from the ledger, opening on today in EAT. Payout viewers
 * who only read balances and holds go to the first Finance page they may open.
 */
export default async function FinancePage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) {
    const first = firstPageFor("finance", session.grants);
    if (first && first !== "/finance") redirect(first);
    notFound();
  }
  const today = eatToday();
  const period = { fromDay: today, toDay: today };
  const result = await financeReportsApi()
    .then((api) => api.dashboard(period))
    .catch(() => null);
  return (
    <>
      <PageHeading title="Overview" section="Finance" />
      <FinanceDashboardView
        initial={result?.ok ? result.data : null}
        initialError={
          result?.ok ? null : (result?.error.message ?? "Could not reach the finance service.")
        }
        initialPeriod={period}
        today={today}
      />
    </>
  );
}

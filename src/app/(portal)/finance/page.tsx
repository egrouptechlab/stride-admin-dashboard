import { notFound, redirect } from "next/navigation";
import { firstPageFor } from "@/components/portal/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { FinanceDashboardView } from "@/features/finance/components/finance-dashboard";
import { financeDashboardApi } from "@/features/finance/dashboard-api";

/**
 * The Finance home: the dashboard (FIN-09) for ledger viewers, opening on today in EAT. Payout
 * viewers who only read balances and holds go to the first Finance page they may open.
 */
export default async function FinancePage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) {
    const first = firstPageFor("finance", session.grants);
    if (first && first !== "/finance") redirect(first);
    notFound();
  }
  const today = eatToday();
  const dashboard = await financeDashboardApi.dashboard(today, today).catch(() => null);
  return (
    <>
      <PageHeading title="Overview" section="Finance" />
      <FinanceDashboardView
        initial={dashboard}
        initialPeriod={{ fromDay: today, toDay: today }}
        today={today}
      />
    </>
  );
}

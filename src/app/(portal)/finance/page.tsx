import { WorkspacePage } from "@/components/portal/workspace-page";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { FinanceDashboardView } from "@/features/finance/components/finance-dashboard";
import { financeDashboardApi } from "@/features/finance/dashboard-api";

/**
 * The Finance home: the dashboard (FIN-09) first for ledger viewers, opening on today in EAT,
 * then the features. Payout viewers who only read balances and holds see the features alone.
 */
export default async function FinancePage() {
  const session = await requireSession();
  const today = eatToday();
  const dashboard = hasPermission(session.grants, PERMISSIONS.ledgerView)
    ? await financeDashboardApi.dashboard(today, today).catch(() => null)
    : undefined;
  return (
    <WorkspacePage
      id="finance"
      lead={
        dashboard !== undefined && (
          <FinanceDashboardView
            initial={dashboard}
            initialPeriod={{ fromDay: today, toDay: today }}
            today={today}
          />
        )
      }
    />
  );
}

import { WorkspacePage } from "@/components/portal/workspace-page";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { payoutsApi } from "@/features/payouts/api";
import { PayoutsDashboardView } from "@/features/payouts/components/dashboard";

/** The Payouts home: the dashboard (PAY-11) first, opening on today in EAT, then the features. */
export default async function PayoutsPage() {
  const session = await requireSession();
  const today = eatToday();
  const dashboard = hasPermission(session.grants, PERMISSIONS.payoutView)
    ? await payoutsApi.dashboard(today, today).catch(() => null)
    : undefined;
  return (
    <WorkspacePage
      id="payouts"
      lead={
        dashboard !== undefined && (
          <PayoutsDashboardView
            initial={dashboard}
            initialPeriod={{ fromDay: today, toDay: today }}
            today={today}
          />
        )
      }
    />
  );
}

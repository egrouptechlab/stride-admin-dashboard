import { notFound, redirect } from "next/navigation";
import { firstPageFor } from "@/components/portal/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { PayoutsDashboardView } from "@/features/payouts/components/dashboard";
import { readLivePayouts, readPayoutsDashboard } from "@/features/payouts/service/live";
import { servedByMock } from "@/lib/api/data-source";

/**
 * The Payouts home: the dashboard (PAY-11), opening on today in EAT, with payout-service's own
 * status counts, unknown outcomes and latest payouts beside the portal API's figures. A user who
 * can't read payouts goes to the first Payouts page they may open; the sidebar lists the rest.
 */
export default async function PayoutsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) {
    const first = firstPageFor("payouts", session.grants);
    if (first && first !== "/payouts") redirect(first);
    notFound();
  }
  const today = eatToday();
  // payout-service's dashboard (the portal API's until it has one) and its live counts.
  const [dashboard, live] = await Promise.all([
    readPayoutsDashboard(today, today),
    readLivePayouts(today, today).catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Overview" section="Payouts" />
      <PayoutsDashboardView
        initial={dashboard}
        initialLive={live}
        sample={servedByMock("/payouts/dashboard")}
        initialPeriod={{ fromDay: today, toDay: today }}
        today={today}
      />
    </>
  );
}

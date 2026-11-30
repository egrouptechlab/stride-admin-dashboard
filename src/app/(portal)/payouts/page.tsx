import { notFound, redirect } from "next/navigation";
import { firstPageFor } from "@/components/portal/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { eatToday } from "@/lib/time";
import { payoutsApi } from "@/features/payouts/api";
import { PayoutsDashboardView } from "@/features/payouts/components/dashboard";

/**
 * The Payouts home: the dashboard (PAY-11), opening on today in EAT. A user who can't read payouts
 * goes to the first Payouts page they may open; the sidebar lists the rest.
 */
export default async function PayoutsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) {
    const first = firstPageFor("payouts", session.grants);
    if (first && first !== "/payouts") redirect(first);
    notFound();
  }
  const today = eatToday();
  const dashboard = await payoutsApi.dashboard(today, today).catch(() => null);
  return (
    <>
      <PageHeading title="Overview" section="Payouts" />
      <PayoutsDashboardView
        initial={dashboard}
        initialPeriod={{ fromDay: today, toDay: today }}
        today={today}
      />
    </>
  );
}

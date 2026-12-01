import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { RoutingRegister } from "@/features/payouts/components/routing-register";
import { payoutsApi } from "@/features/payouts/api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { servedByMock } from "@/lib/api/data-source";

export default async function PayoutRoutesPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.routeManage)) notFound();
  const [routes, options] = await Promise.all([
    payoutsApi.payoutRoutes().catch(() => null),
    payoutsApi.payoutRoutingOptions().catch(() => null),
  ]);
  return (
    <>
      <PageHeading
        title="Routes and funding"
        section="Payouts"
        sample={servedByMock("/payouts/routes")}
      />
      {routes && options ? (
        <RoutingRegister initial={routes} options={options} />
      ) : (
        <AlertBanner tone="warning">
          Routing data could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

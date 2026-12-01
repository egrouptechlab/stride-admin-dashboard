import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { FloatRegister } from "@/features/payouts/components/float-register";
import { payoutsApi } from "@/features/payouts/api";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { servedByMock } from "@/lib/api/data-source";

export default async function FloatPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.payoutView)) notFound();
  const data = await payoutsApi.fundingAccounts().catch(() => null);
  return (
    <>
      <PageHeading
        title="Float"
        section="Payouts"
        sample={servedByMock("/payouts/funding-accounts")}
      />
      {data ? (
        <FloatRegister
          initial={data}
          canQuery={hasPermission(session.grants, PERMISSIONS.payoutStatusQuery)}
          canEditThreshold={hasPermission(session.grants, PERMISSIONS.routeManage)}
        />
      ) : (
        <AlertBanner tone="warning">
          Funding accounts could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

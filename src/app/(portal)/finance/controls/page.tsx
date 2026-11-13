import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeApi } from "@/features/finance/api";
import { LedgerControlsView } from "@/features/finance/components/controls";

/** FIN-03: the ledger's integrity checks; `psp.ledger.view`. */
export default async function LedgerControlsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const data = await financeApi.controls().catch(() => null);
  return (
    <>
      <PageHeading title="Ledger controls" section="Finance" />
      {data ? (
        <LedgerControlsView data={data} />
      ) : (
        <AlertBanner tone="warning">
          The ledger controls could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { textParam } from "@/lib/url-params";
import { financeReportsApi } from "@/features/finance/service/api";
import { AdjustmentEditor } from "@/features/finance/components/adjustment-editor";

/**
 * FIN-06: prepare an adjustment; `backoffice.ledger.adjust`. It waits for another person in Finance and
 * posts only when they approve. `?corrects=` starts the reference, e.g. from an entry.
 */
export default async function NewAdjustmentPage({
  searchParams,
}: PageProps<"/finance/adjustments/new">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerAdjust)) notFound();
  const params = await searchParams;
  // The currencies the ledger keeps books in: one trial balance row each, live from finance-service.
  const controls = await financeReportsApi()
    .then((api) => api.controls())
    .catch(() => null);
  const currencies = controls?.ok ? controls.data.trialBalance.map((row) => row.currency) : [];
  return (
    <>
      <PageHeading title="New adjustment" section="Finance" />
      {currencies.length ? (
        <AdjustmentEditor currencies={currencies} corrects={textParam(params.corrects, 80)} />
      ) : (
        <AlertBanner tone="warning">
          The ledger&apos;s currencies could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

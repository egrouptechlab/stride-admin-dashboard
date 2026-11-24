import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { enumParam } from "@/lib/url-params";
import { financeApi } from "@/features/finance/api";
import { ReconciliationView } from "@/features/finance/components/reconciliation-view";
import {
  RECONCILIATION_CHECKS,
  reconciliationPeriod,
  type BreakQuery,
} from "@/features/finance/reconciliation";
import { DEFAULT_PAGE_SIZE } from "@/lib/api/list";

/** FIN-04: the four reconciliation checks and their breaks; `psp.ledger.view`, read-only. */
export default async function ReconciliationPage({
  searchParams,
}: PageProps<"/finance/reconciliation">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const params = await searchParams;
  const period = reconciliationPeriod(params.from, params.to);
  const initialQuery: BreakQuery = {
    ...period,
    check: enumParam(params.check, RECONCILIATION_CHECKS) ?? "collections",
    page: 1,
    pageSize: DEFAULT_PAGE_SIZE,
  };
  const [summary, breaks] = await Promise.all([
    financeApi.reconciliation(period).catch(() => null),
    financeApi.breaks(initialQuery).catch(() => null),
  ]);
  return (
    <>
      <PageHeading title="Reconciliation" section="Finance" />
      {summary && breaks ? (
        <ReconciliationView
          initialSummary={summary}
          initialBreaks={breaks}
          initialQuery={initialQuery}
        />
      ) : (
        <AlertBanner tone="warning">
          The reconciliation checks could not be run. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}

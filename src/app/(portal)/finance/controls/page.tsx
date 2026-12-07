import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeReportsApi } from "@/features/finance/service/api";
import { ReportProblem } from "@/features/finance/service/components/cells";
import { ControlsView } from "@/features/finance/service/components/controls-view";

/** The ledger's integrity checks, always fresh from finance-service; `psp.ledger.view`. */
export default async function LedgerControlsPage() {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const result = await (await financeReportsApi()).controls();
  return (
    <>
      <PageHeading title="Ledger controls" section="Finance" />
      {result.ok ? <ControlsView data={result.data} /> : <ReportProblem error={result.error} />}
    </>
  );
}

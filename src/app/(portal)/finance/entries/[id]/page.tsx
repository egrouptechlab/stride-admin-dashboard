import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeReportsApi } from "@/features/finance/service/api";
import { ReportProblem } from "@/features/finance/service/components/cells";
import { EntryView } from "@/features/finance/service/components/entry-view";

/** One journal entry and its lines, live from the ledger; `backoffice.ledger.view`. */
export default async function JournalEntryPage({ params }: PageProps<"/finance/entries/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { id } = await params;
  const entryId = Number(id);
  if (!Number.isSafeInteger(entryId) || entryId < 1) notFound();
  const result = await (await financeReportsApi()).entry(entryId);
  if (!result.ok && result.error.status === 404) notFound();
  return (
    <>
      <PageHeading title={`Journal entry JE-${entryId}`} section="Finance / Journal entries" />
      {result.ok ? (
        <EntryView
          data={result.data}
          canAdjust={hasPermission(session.grants, PERMISSIONS.ledgerAdjust)}
        />
      ) : (
        <ReportProblem error={result.error} />
      )}
    </>
  );
}

import { notFound } from "next/navigation";
import { PageHeading } from "@/components/portal/page-heading";
import { AlertBanner } from "@/components/ui/alert-banner";
import { PERMISSIONS } from "@/lib/auth/catalog";
import { hasPermission } from "@/lib/auth/permissions";
import { requireSession } from "@/lib/auth/session-server";
import { financeApi } from "@/features/finance/api";
import { EntryDetail } from "@/features/finance/components/entry-detail";

/** FIN-02: one ledger entry and its lines; `psp.ledger.view`. Global search's `LE-…` lands here. */
export default async function LedgerEntryPage({ params }: PageProps<"/finance/entries/[id]">) {
  const session = await requireSession();
  if (!hasPermission(session.grants, PERMISSIONS.ledgerView)) notFound();
  const { id } = await params;
  const entryId = Number(id);
  if (!Number.isSafeInteger(entryId) || entryId < 1) notFound();
  const result = await financeApi.entry(entryId).then(
    (data) => ({ data }),
    () => ({ data: undefined })
  );
  if (result.data === null) notFound();
  return (
    <>
      <PageHeading title={`Ledger entry LE-${entryId}`} section="Finance" />
      {result.data ? (
        <EntryDetail entry={result.data} />
      ) : (
        <AlertBanner tone="warning">
          The entry could not be loaded. Refresh the page to try again.
        </AlertBanner>
      )}
    </>
  );
}
